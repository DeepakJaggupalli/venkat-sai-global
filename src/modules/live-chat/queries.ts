import "server-only";

import { and, asc, count, desc, eq, gt, isNotNull, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { liveChatAgents, liveChatMessages, liveChats, users } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { maskPhone } from "@/lib/format";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getOfficeHours } from "@/modules/office-hours/queries";
import { getSetting } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";

import { chatAvailability, clampPresenceMinutes, isUnreadForStaff, LIVE_CHAT_MESSAGES_PAGE, LIVE_CHAT_TABS, LIVE_CHAT_VIEW_PERMISSION, type LiveChatAvailability, type LiveChatTab } from "./rules";
import type { LiveChatDetail, LiveChatListItem, VisitorChatState } from "./types";

/** Reads of the website chat: the visitor's own chat (by token hash) and the staff inbox (support.view). */

// ---------------------------------------------------------------------------
// Availability
// ---------------------------------------------------------------------------

/**
 * online / away / closed now. Office hours count only while site.live_chat_hours is on (its parents include
 * site.office_hours) and weekly hours are set.
 */
export async function getChatAvailability(now: Date = new Date()): Promise<LiveChatAvailability> {
  const [agents, presenceMinutes, hoursOn] = await Promise.all([
    db.select({ available: liveChatAgents.available, lastSeenAt: liveChatAgents.lastSeenAt }).from(liveChatAgents).where(eq(liveChatAgents.available, true)),
    getSetting("live_chat.presence_minutes"),
    featureOn("site.live_chat_hours"),
  ]);
  let officeOpen: boolean | null = null;
  if (hoursOn) {
    const hours = await getOfficeHours(now);
    if (hours.set) officeOpen = hours.status.state === "open" || hours.status.state === "closing_soon";
  }
  return chatAvailability({ agents, now, presenceMinutes: clampPresenceMinutes(presenceMinutes), officeOpen });
}

/** Staff counted as available now (for the inbox header). */
export async function countAvailableAgents(now: Date = new Date()): Promise<number> {
  const presenceMinutes = clampPresenceMinutes(await getSetting("live_chat.presence_minutes"));
  const since = new Date(now.getTime() - presenceMinutes * 60_000);
  const [row] = await db
    .select({ n: count() })
    .from(liveChatAgents)
    .where(and(eq(liveChatAgents.available, true), isNotNull(liveChatAgents.lastSeenAt), gt(liveChatAgents.lastSeenAt, since)));
  return row?.n ?? 0;
}

export async function getMyChatAgent(userId: string): Promise<{ available: boolean }> {
  const [row] = await db.select({ available: liveChatAgents.available }).from(liveChatAgents).where(eq(liveChatAgents.userId, userId)).limit(1);
  return { available: row?.available ?? false };
}

// ---------------------------------------------------------------------------
// Visitor
// ---------------------------------------------------------------------------

/** The visitor's latest chat (any status), or null. */
export async function findVisitorChat(tokenHash: string): Promise<typeof liveChats.$inferSelect | null> {
  const [row] = await db.select().from(liveChats).where(eq(liveChats.visitorTokenHash, tokenHash)).orderBy(desc(liveChats.createdAt)).limit(1);
  return row ?? null;
}

/** State for the visitor window: availability and the latest chat with the messages after `after` (no staff names). */
export async function getVisitorChatState(tokenHash: string | null, after: Date | null, now: Date = new Date()): Promise<VisitorChatState> {
  const [availability, chat] = await Promise.all([getChatAvailability(now), tokenHash ? findVisitorChat(tokenHash) : Promise.resolve(null)]);
  if (!chat) return { availability, chat: null, cursor: null };
  const rows = await db
    .select({ id: liveChatMessages.id, sender: liveChatMessages.sender, body: liveChatMessages.body, createdAt: liveChatMessages.createdAt })
    .from(liveChatMessages)
    .where(and(eq(liveChatMessages.chatId, chat.id), after ? gt(liveChatMessages.createdAt, after) : undefined))
    .orderBy(asc(liveChatMessages.createdAt), asc(liveChatMessages.id))
    .limit(LIVE_CHAT_MESSAGES_PAGE);
  const last = rows.at(-1);
  return {
    availability,
    chat: {
      code: chat.code,
      status: chat.status,
      closedReason: chat.closedReason,
      messages: rows.map((r) => ({ id: r.id, sender: r.sender, body: r.body, at: r.createdAt.toISOString() })),
    },
    cursor: last ? last.createdAt.toISOString() : (after?.toISOString() ?? null),
  };
}

// ---------------------------------------------------------------------------
// Staff inbox
// ---------------------------------------------------------------------------

function assertInboxStaff(ctx: StaffContext): void {
  if (!staffCan(ctx, LIVE_CHAT_VIEW_PERMISSION)) throw new ActionError("You do not have permission to see website chats.", { code: "forbidden" });
}

const assignee = alias(users, "live_chat_assignee");

const listColumns = {
  id: liveChats.id,
  code: liveChats.code,
  status: liveChats.status,
  visitorName: liveChats.visitorName,
  visitorPhone: liveChats.visitorPhone,
  locale: liveChats.locale,
  pagePath: liveChats.pagePath,
  assignedUserId: liveChats.assignedUserId,
  assigneeName: assignee.displayName,
  lastVisitorMessageAt: liveChats.lastVisitorMessageAt,
  lastStaffMessageAt: liveChats.lastStaffMessageAt,
  staffSeenAt: liveChats.staffSeenAt,
  closedReason: liveChats.closedReason,
  closedAt: liveChats.closedAt,
  createdAt: liveChats.createdAt,
};

type ListRow = Omit<LiveChatListItem, "hasPhone" | "assignedToMe" | "unread"> & {
  visitorPhone: string | null;
  assignedUserId: string | null;
  staffSeenAt: Date | null;
};

function toItem(ctx: StaffContext, r: ListRow): LiveChatListItem {
  return {
    id: r.id,
    code: r.code,
    status: r.status,
    visitorName: r.visitorName,
    hasPhone: Boolean(r.visitorPhone),
    locale: r.locale,
    pagePath: r.pagePath,
    assigneeName: r.assigneeName,
    assignedToMe: r.assignedUserId === ctx.user.id,
    unread: r.status !== "closed" && isUnreadForStaff(r),
    lastVisitorMessageAt: r.lastVisitorMessageAt,
    lastStaffMessageAt: r.lastStaffMessageAt,
    closedReason: r.closedReason,
    closedAt: r.closedAt,
    createdAt: r.createdAt,
  };
}

const TAB_ORDER: Record<LiveChatTab, SQL[]> = {
  waiting: [asc(liveChats.createdAt)],
  open: [desc(liveChats.updatedAt)],
  closed: [desc(liveChats.closedAt)],
};

export async function countLiveChatTabs(ctx: StaffContext): Promise<Record<LiveChatTab, number>> {
  assertInboxStaff(ctx);
  const rows = await db.select({ status: liveChats.status, n: count() }).from(liveChats).groupBy(liveChats.status);
  const counts = Object.fromEntries(LIVE_CHAT_TABS.map((t) => [t, 0])) as Record<LiveChatTab, number>;
  for (const r of rows) counts[r.status] = r.n;
  return counts;
}

export async function listLiveChats(ctx: StaffContext, tab: LiveChatTab, page: PageQuery): Promise<Paginated<LiveChatListItem>> {
  assertInboxStaff(ctx);
  const where = eq(liveChats.status, tab);
  const [rows, [total]] = await Promise.all([
    db.select(listColumns).from(liveChats).leftJoin(assignee, eq(assignee.id, liveChats.assignedUserId)).where(where).orderBy(...TAB_ORDER[tab]).limit(page.pageSize).offset(page.offset),
    db.select({ n: count() }).from(liveChats).where(where),
  ]);
  return paginated(
    rows.map((r) => toItem(ctx, r)),
    total?.n ?? 0,
    page,
  );
}

/** One chat with its messages (staff names on staff lines). The phone number is masked; revealing is a logged service call. */
export async function getLiveChatDetail(ctx: StaffContext, id: string): Promise<LiveChatDetail | null> {
  assertInboxStaff(ctx);
  const closer = alias(users, "live_chat_closer");
  const [row] = await db
    .select({
      ...listColumns,
      consentToContact: liveChats.consentToContact,
      privacyNoticeVersion: liveChats.privacyNoticeVersion,
      visitorSeenAt: liveChats.visitorSeenAt,
      closedByName: closer.displayName,
    })
    .from(liveChats)
    .leftJoin(assignee, eq(assignee.id, liveChats.assignedUserId))
    .leftJoin(closer, eq(closer.id, liveChats.closedByUserId))
    .where(eq(liveChats.id, id))
    .limit(1);
  if (!row) return null;
  const author = alias(users, "live_chat_author");
  const messages = await db
    .select({ id: liveChatMessages.id, sender: liveChatMessages.sender, body: liveChatMessages.body, staffUserId: liveChatMessages.staffUserId, staffName: author.displayName, createdAt: liveChatMessages.createdAt })
    .from(liveChatMessages)
    .leftJoin(author, eq(author.id, liveChatMessages.staffUserId))
    .where(eq(liveChatMessages.chatId, id))
    .orderBy(asc(liveChatMessages.createdAt), asc(liveChatMessages.id));
  return {
    ...toItem(ctx, row),
    phoneMasked: row.visitorPhone ? maskPhone(row.visitorPhone) : null,
    consentToContact: row.consentToContact,
    privacyNoticeVersion: row.privacyNoticeVersion,
    staffSeenAt: row.staffSeenAt,
    visitorSeenAt: row.visitorSeenAt,
    closedByName: row.closedByName,
    messages,
  };
}
