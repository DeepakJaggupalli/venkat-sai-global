import "server-only";

import { and, count, desc, eq, gt, inArray, isNull, lte } from "drizzle-orm";

import { db } from "@/db";
import { leads, staffCalendarFeeds, users } from "@/db/schema";
import { env } from "@/lib/env";
import { localDate } from "@/modules/analytics/range";
import { countHelpRequests } from "@/modules/help-requests/queries";
import { isValidTimeZone } from "@/modules/identity/account";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { OPEN_LEAD_STATUSES } from "@/modules/operations/constants";
import { myTaskCounts } from "@/modules/operations/work-queries";
import { forbiddenError } from "@/modules/organizations/errors";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import {
  CALENDAR_FEED_TYPES,
  CALENDAR_TYPES,
  CALENDAR_VIEWS,
  calendarHref,
  FEED_LINK_DAYS,
  feedCapAt,
  monthGrid,
  normaliseAnchor,
  parseTypesParam,
  rangeTitle,
  selectedTypes,
  shiftAnchor,
  viewRange,
  visibleTypes,
  WEB_SOURCE_LIMIT,
} from "./rules";
import type { CalendarParams } from "./schemas";
import { loadCalendarItems } from "./sources";
import { feedLinks } from "./tokens";
import type { CalendarPageData, CalendarType, FeedAdminRow, OwnFeedState, StillOpen } from "./types";

const DAY_MS = 86_400_000;
/** Most links listed for an admin (one per staff member, so the office never comes near it). */
const ADMIN_LIST_LIMIT = 200;

/** The viewer's zone: the account time zone (Account security), else the platform default (India time). */
export function viewerZone(ctx: StaffContext): string {
  const own = ctx.user.timezone;
  return own && isValidTimeZone(own) ? own : env().DEFAULT_TIMEZONE;
}

/** Kinds kept from a stored list, in display order (a stored kind that is no longer offered is dropped). */
export function knownTypes(stored: readonly string[], allowed: readonly CalendarType[] = CALENDAR_TYPES): CalendarType[] {
  return allowed.filter((t) => stored.includes(t));
}

/** Everything /admin/calendar shows for this staff member. */
export async function getCalendarPage(ctx: StaffContext, params: CalendarParams, now: Date = new Date()): Promise<CalendarPageData> {
  const zone = viewerZone(ctx);
  const today = localDate(now, zone);
  const view = params.view;
  const date = params.date ?? today;
  const anchor = normaliseAnchor(view, date);
  const range = viewRange(view, anchor);
  const enabled = await enabledFeatures();
  const visible = visibleTypes(ctx.permissions, enabled);
  const selected = selectedTypes(parseTypesParam(params.types), visible);
  const allSelected = selected.length === visible.length;
  const typesParam = allSelected ? null : selected;
  const href = (v: typeof view, d: string | null) => calendarHref({ view: v, date: d, types: typesParam, today });

  const [loaded, stillOpen] = await Promise.all([
    loadCalendarItems(ctx, { from: range.from, to: range.to, zone, selected, limit: WEB_SOURCE_LIMIT, now, forFeed: false, enabled }),
    getStillOpen(ctx, now),
  ]);

  return {
    view,
    anchor,
    today,
    zone,
    from: range.from,
    to: range.to,
    title: rangeTitle(view, range),
    prevHref: href(view, shiftAnchor(view, anchor, -1)),
    nextHref: href(view, shiftAnchor(view, anchor, 1)),
    todayHref: href(view, null),
    // Switching views keeps the day the person was looking at.
    viewHrefs: Object.fromEntries(CALENDAR_VIEWS.map((v) => [v, href(v, date)])) as CalendarPageData["viewHrefs"],
    typesParam,
    visibleTypes: visible,
    selectedTypes: selected,
    allSelected,
    items: loaded.items,
    weeks: view === "month" ? monthGrid(anchor).weeks : undefined,
    truncated: loaded.truncated,
    failed: loaded.failed,
    stillOpen,
  };
}

/**
 * "Still open from earlier": open help requests (candidates.manage), the viewer's overdue tasks, and lead follow-ups
 * whose date has passed (leads.view). The counts use the same rules as the lists they link to.
 */
export async function getStillOpen(ctx: StaffContext, now: Date = new Date()): Promise<StillOpen> {
  const [help, mine, followUps] = await Promise.all([
    staffCan(ctx, "candidates.manage") ? countHelpRequests(ctx) : null,
    myTaskCounts(ctx),
    staffCan(ctx, "leads.view")
      ? db
          .select({ n: count() })
          .from(leads)
          .where(and(inArray(leads.status, [...OPEN_LEAD_STATUSES]), lte(leads.nextFollowUpAt, now)))
      : null,
  ]);
  return {
    helpRequests: help ? help.open + help.in_progress : null,
    overdueTasks: mine.overdue,
    overdueFollowUps: followUps ? (followUps[0]?.n ?? 0) : null,
  };
}

/** The staff member's own calendar link (the link page). The URL is rebuilt from the row: the token is deterministic. */
export async function getOwnFeed(ctx: StaffContext, now: Date = new Date()): Promise<OwnFeedState> {
  const [row] = await db.select().from(staffCalendarFeeds).where(eq(staffCalendarFeeds.userId, ctx.user.id)).limit(1);
  if (!row) return { state: "none", types: [] };
  const types = knownTypes(row.types, CALENDAR_FEED_TYPES);
  if (row.stoppedAt) {
    const [by] = row.stoppedByUserId ? await db.select({ name: users.displayName }).from(users).where(eq(users.id, row.stoppedByUserId)).limit(1) : [];
    return {
      state: "stopped",
      types,
      stoppedAt: row.stoppedAt,
      stoppedByName: by?.name ?? null,
      stoppedByAdmin: row.stoppedByUserId !== null && row.stoppedByUserId !== ctx.user.id,
    };
  }
  const worksUntil = feedCapAt(row.linkIssuedAt);
  if (worksUntil.getTime() <= now.getTime()) return { state: "expired", types, madeAt: row.linkIssuedAt, worksUntil, lastReadAt: row.lastReadAt };
  return { state: "active", types, ...feedLinks(row.id, row.linkIssuedAt, row.linkVersion), madeAt: row.linkIssuedAt, worksUntil, lastReadAt: row.lastReadAt };
}

/** Working calendar links of every staff member, newest first (users.security: the admin list on the link page). */
export async function listActiveFeeds(ctx: StaffContext, now: Date = new Date()): Promise<FeedAdminRow[]> {
  if (!staffCan(ctx, "users.security")) throw forbiddenError();
  const madeAfter = new Date(now.getTime() - FEED_LINK_DAYS * DAY_MS);
  const rows = await db
    .select({
      feedId: staffCalendarFeeds.id,
      userId: staffCalendarFeeds.userId,
      name: users.displayName,
      types: staffCalendarFeeds.types,
      madeAt: staffCalendarFeeds.linkIssuedAt,
      lastReadAt: staffCalendarFeeds.lastReadAt,
    })
    .from(staffCalendarFeeds)
    .innerJoin(users, eq(users.id, staffCalendarFeeds.userId))
    .where(and(isNull(staffCalendarFeeds.stoppedAt), gt(staffCalendarFeeds.linkIssuedAt, madeAfter)))
    .orderBy(desc(staffCalendarFeeds.linkIssuedAt), desc(staffCalendarFeeds.id))
    .limit(ADMIN_LIST_LIMIT);
  return rows.map((r) => ({ ...r, types: knownTypes(r.types, CALENDAR_FEED_TYPES), worksUntil: feedCapAt(r.madeAt) }));
}
