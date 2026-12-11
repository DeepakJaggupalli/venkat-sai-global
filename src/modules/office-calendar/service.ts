import "server-only";

import { and, eq, isNull, lt, or, sql } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { staffCalendarFeeds } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { absoluteUrl } from "@/lib/env";
import { localDate } from "@/modules/analytics/range";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { forbiddenError, invalidStateError, notFoundError } from "@/modules/organizations/errors";
import { loadStaffContextForUser } from "@/modules/privacy/staff-context";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { buildCalendarFeed } from "./ics";
import { knownTypes, viewerZone } from "./queries";
import { CALENDAR_FEED_TYPES, CALENDAR_LINK_PATH, dayHeading, FEED_SOURCE_LIMIT, feedCapAt, feedRange, feedRenewDue, READ_TOUCH_MINUTES, visibleTypes } from "./rules";
import type { FeedTypesInput, StopStaffLinkInput } from "./schemas";
import { loadCalendarItems } from "./sources";
import { feedLinks, type FeedTokenClaims } from "./tokens";

/**
 * Calendar link writes and the feed itself. Every write runs in one transaction with an audit row that never holds
 * the token or the URL. Staff only ever change their own link (the user id comes from the session, never the form);
 * stopping someone else's needs users.security. A version bump ends every older copy of a link at once.
 */

type FeedRow = typeof staffCalendarFeeds.$inferSelect;

/** Tokens carry whole seconds, so the issue time is stored without milliseconds (the link stays deterministic). */
function issueInstant(now: Date): Date {
  return new Date(Math.floor(now.getTime() / 1000) * 1000);
}

function isWorking(row: Pick<FeedRow, "stoppedAt" | "linkIssuedAt">, now: Date): boolean {
  return row.stoppedAt === null && feedCapAt(row.linkIssuedAt).getTime() > now.getTime();
}

function auditFeed(ctx: StaffContext, feedId: string, action: string, metadata: Record<string, unknown>, tx: DbOrTx) {
  return audit({ action, entityType: "staff_calendar_feed", entityId: feedId, actorUserId: ctx.user.id, metadata, tx });
}

/**
 * Make or change the person's link. Kinds must be ones a link may carry and the person may see today.
 * No link yet: a new one (version 1). A working link: only the kinds change, so the link stays the same. A stopped or
 * expired link: a new link (version + 1); the old one never works again.
 */
export async function saveOwnFeed(ctx: StaffContext, input: FeedTypesInput, now: Date = new Date()): Promise<{ url: string }> {
  const allowed = knownTypes(visibleTypes(ctx.permissions, await enabledFeatures()), CALENDAR_FEED_TYPES);
  if (!input.types.length || input.types.some((t) => !allowed.includes(t))) {
    throw new ActionError("Choose kinds of dates you can see.", { code: "invalid_types", fieldErrors: { types: ["Choose kinds of dates you can see"] } });
  }
  const types = knownTypes(input.types, CALENDAR_FEED_TYPES);
  const issuedAt = issueInstant(now);
  return db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(staffCalendarFeeds)
      .values({ userId: ctx.user.id, types, linkVersion: 1, linkIssuedAt: issuedAt })
      .onConflictDoNothing({ target: staffCalendarFeeds.userId })
      .returning();
    let row: FeedRow;
    if (inserted) {
      row = inserted;
    } else {
      const [current] = await tx.select().from(staffCalendarFeeds).where(eq(staffCalendarFeeds.userId, ctx.user.id)).for("update").limit(1);
      if (!current) throw notFoundError("Your calendar link could not be found. Please try again.");
      const values = isWorking(current, now) ? { types } : { types, linkVersion: current.linkVersion + 1, linkIssuedAt: issuedAt, stoppedAt: null, stoppedByUserId: null };
      [row] = (await tx.update(staffCalendarFeeds).set(values).where(eq(staffCalendarFeeds.id, current.id)).returning()) as [FeedRow];
    }
    await auditFeed(ctx, row.id, "office_calendar.link_saved", { types, version: row.linkVersion, created: Boolean(inserted) }, tx);
    return { url: feedLinks(row.id, row.linkIssuedAt, row.linkVersion).url };
  });
}

/** New link: every older copy stops working at once (also brings back a stopped or expired link). */
export async function renewOwnFeed(ctx: StaffContext, now: Date = new Date()): Promise<{ url: string }> {
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(staffCalendarFeeds).where(eq(staffCalendarFeeds.userId, ctx.user.id)).for("update").limit(1);
    if (!current) throw notFoundError("You have no calendar link yet. Choose the kinds of dates and make one.");
    const [row] = (await tx
      .update(staffCalendarFeeds)
      .set({ linkVersion: current.linkVersion + 1, linkIssuedAt: issueInstant(now), stoppedAt: null, stoppedByUserId: null })
      .where(eq(staffCalendarFeeds.id, current.id))
      .returning()) as [FeedRow];
    await auditFeed(ctx, row.id, "office_calendar.link_renewed", { version: row.linkVersion }, tx);
    return { url: feedLinks(row.id, row.linkIssuedAt, row.linkVersion).url };
  });
}

/** Stop a link once (conditional update): the version goes up, so no copy works any more. */
async function stopWhere(ctx: StaffContext, where: ReturnType<typeof eq>, now: Date, tx: DbOrTx): Promise<FeedRow> {
  const [row] = await tx
    .update(staffCalendarFeeds)
    .set({ linkVersion: sql`${staffCalendarFeeds.linkVersion} + 1`, stoppedAt: now, stoppedByUserId: ctx.user.id })
    .where(and(where, isNull(staffCalendarFeeds.stoppedAt)))
    .returning();
  if (row) return row;
  const [exists] = await tx.select({ id: staffCalendarFeeds.id }).from(staffCalendarFeeds).where(where).limit(1);
  if (!exists) throw notFoundError("This calendar link could not be found.");
  throw invalidStateError("This calendar link is already stopped.");
}

export async function stopOwnFeed(ctx: StaffContext, now: Date = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await stopWhere(ctx, eq(staffCalendarFeeds.userId, ctx.user.id), now, tx);
    await auditFeed(ctx, row.id, "office_calendar.link_stopped", { version: row.linkVersion, byAdmin: false }, tx);
  });
}

/** An admin with users.security stops a staff member's link (no message is sent; the link page says who stopped it). */
export async function stopStaffFeed(ctx: StaffContext, input: StopStaffLinkInput, now: Date = new Date()): Promise<void> {
  if (!staffCan(ctx, "users.security")) throw forbiddenError();
  await db.transaction(async (tx) => {
    const row = await stopWhere(ctx, eq(staffCalendarFeeds.id, input.feedId), now, tx);
    await auditFeed(ctx, row.id, "office_calendar.link_stopped", { userId: row.userId, version: row.linkVersion, byAdmin: true }, tx);
  });
}

/**
 * The calendar file for a link (route only), or null for every refusal: unknown, replaced or stopped link, past its
 * cap, an account that is no longer active staff, or two-factor set-up missing while required. One answer for all of
 * them, so the route is no oracle. The kinds are the stored ones that a link may carry and the person may see today,
 * checked again on every read. lastReadAt is written at most once an hour; reads are not audited.
 */
export async function buildFeed(claims: FeedTokenClaims, now: Date = new Date()): Promise<string | null> {
  if (claims.pastCap) return null;
  const [row] = await db.select().from(staffCalendarFeeds).where(eq(staffCalendarFeeds.id, claims.feedId)).limit(1);
  if (!row || row.linkVersion !== claims.version || !isWorking(row, now)) return null;
  const ctx = await loadStaffContextForUser(row.userId);
  if (!ctx || (await staffTwoFactorMissing(ctx))) return null;

  const enabled = await enabledFeatures();
  const types = knownTypes(visibleTypes(ctx.permissions, enabled), CALENDAR_FEED_TYPES).filter((t) => row.types.includes(t));
  const zone = viewerZone(ctx);
  const today = localDate(now, zone);
  const range = feedRange(today);
  const { items } = types.length
    ? await loadCalendarItems(ctx, { from: range.from, to: range.to, zone, selected: types, limit: FEED_SOURCE_LIMIT, now, forFeed: true, enabled })
    : { items: [] };
  const capAt = feedCapAt(row.linkIssuedAt);
  const renewNotice = feedRenewDue(capAt, now) ? { date: today, stopsOn: dayHeading(localDate(capAt, zone)), url: absoluteUrl(CALENDAR_LINK_PATH) } : undefined;

  const touchBefore = new Date(now.getTime() - READ_TOUCH_MINUTES * 60_000);
  await db
    .update(staffCalendarFeeds)
    .set({ lastReadAt: now })
    .where(and(eq(staffCalendarFeeds.id, row.id), or(isNull(staffCalendarFeeds.lastReadAt), lt(staffCalendarFeeds.lastReadAt, touchBefore))));

  return buildCalendarFeed({ items, now, appUrl: absoluteUrl("/"), renewNotice });
}
