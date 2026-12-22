import "server-only";

import { and, desc, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { liveChatAgents, liveChatMessages, liveChats } from "@/db/schema";
import type { LiveChatCloseReason } from "@/db/schema/live-chats";
import { ActionError } from "@/lib/actions";
import { nextCode } from "@/lib/codes";
import { rateLimit } from "@/lib/rate-limit";
import { audit, logDataAccess } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { notifyStaff } from "@/modules/notifications";
import { getSetting } from "@/modules/settings";
import { assertFeature, featureOff } from "@/modules/settings/feature-gate";

import { getChatAvailability } from "./queries";
import { clampKeepDays, LIVE_CHAT_IDLE_HOURS, LIVE_CHAT_LIMITS, LIVE_CHAT_MANAGE_PERMISSION, LIVE_CHAT_VIEW_PERMISSION, liveChatAdminHref, type LiveChatSystemLine } from "./rules";
import type { ChatStartInput, LiveChatCloseInput, LiveChatReplyInput, LiveChatSuggestInput } from "./schemas";

/**
 * Website chat: visitors write from the chat window (no account; token cookie, rate limits, phone only with consent)
 * and staff answer from /admin/chat. Every reply is typed by a staff member; nothing here answers on its own. Never
 * the message text, name or number in alerts, audit metadata or logs.
 */

type ChatRow = typeof liveChats.$inferSelect;
type VisitorMeta = { tokenHash: string; ipHash: string | null };

const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH = 200;
const MAX_BATCHES = 50;

async function enforce(limits: { key: string; limit: number }[]): Promise<void> {
  for (const l of limits) {
    const result = await rateLimit(l.key, l.limit, LIVE_CHAT_LIMITS.windowSeconds);
    if (!result.allowed) throw new ActionError("Too many messages in a short time. Please wait a few minutes.", { code: "rate_limited" });
  }
}

function messageLimits(meta: VisitorMeta) {
  return [
    { key: `live-chat:msg:${meta.tokenHash}`, limit: LIVE_CHAT_LIMITS.messagesPerToken },
    ...(meta.ipHash ? [{ key: `live-chat:msg-ip:${meta.ipHash}`, limit: LIVE_CHAT_LIMITS.messagesPerIp }] : []),
  ];
}

/** The visitor's chat that is still waiting or open. */
async function activeVisitorChat(tokenHash: string, tx: DbOrTx = db): Promise<ChatRow | null> {
  const [row] = await tx
    .select()
    .from(liveChats)
    .where(and(eq(liveChats.visitorTokenHash, tokenHash), ne(liveChats.status, "closed")))
    .orderBy(desc(liveChats.createdAt))
    .limit(1);
  return row ?? null;
}

async function addSystemLine(tx: DbOrTx, chatId: string, line: LiveChatSystemLine): Promise<void> {
  await tx.insert(liveChatMessages).values({ chatId, sender: "system", body: line });
}

// ---------------------------------------------------------------------------
// Visitor (called by /api/v1/chat)
// ---------------------------------------------------------------------------

/**
 * First message. While the visitor already has a waiting or open chat, the message joins it instead. Outside office
 * hours (site.live_chat_hours) no new chat starts. Staff with support.view get an in-app alert (code and page only).
 */
export async function startVisitorChat(input: ChatStartInput, meta: VisitorMeta, now: Date = new Date()): Promise<{ code: string }> {
  await assertFeature("site.live_chat");
  const active = await activeVisitorChat(meta.tokenHash);
  if (active) {
    await sendVisitorMessage(input.message, meta, now);
    return { code: active.code };
  }
  if ((await getChatAvailability(now)) === "closed") throw new ActionError("The office is closed now.", { code: "closed" });
  await enforce([
    { key: `live-chat:start:${meta.tokenHash}`, limit: LIVE_CHAT_LIMITS.startsPerToken },
    ...(meta.ipHash ? [{ key: `live-chat:start-ip:${meta.ipHash}`, limit: LIVE_CHAT_LIMITS.startsPerIp }] : []),
    ...messageLimits(meta),
  ]);
  const policyVersion = await getSetting("privacy.policy_version");
  const phone = input.phone && input.consent ? input.phone : null;

  return db.transaction(async (tx) => {
    const code = await nextCode("CHT", { tx });
    const [chat] = await tx
      .insert(liveChats)
      .values({
        code,
        visitorTokenHash: meta.tokenHash,
        visitorName: input.name ?? null,
        visitorPhone: phone,
        locale: input.locale,
        pagePath: input.pagePath ?? null,
        status: "waiting",
        consentToContact: Boolean(phone),
        privacyNoticeVersion: policyVersion,
        ipHash: meta.ipHash,
        lastVisitorMessageAt: now,
      })
      .returning({ id: liveChats.id });
    await tx.insert(liveChatMessages).values({ chatId: chat!.id, sender: "visitor", body: input.message });
    await audit({
      action: "live_chat.started",
      entityType: "live_chat",
      entityId: chat!.id,
      actorType: "anonymous",
      actorUserId: null,
      metadata: { code, locale: input.locale, page: input.pagePath ?? null, phoneShared: Boolean(phone) },
      tx,
    });
    await notifyStaff(
      {
        event: "live_chat.started",
        permission: LIVE_CHAT_VIEW_PERMISSION,
        data: { code, page: input.pagePath ?? "" },
        link: liveChatAdminHref(chat!.id),
        channels: ["in_app"],
        dedupeKey: `live-chat-started:${chat!.id}`,
      },
      { tx },
    );
    return { code };
  });
}

/** One more visitor message in the waiting or open chat. */
export async function sendVisitorMessage(message: string, meta: VisitorMeta, now: Date = new Date()): Promise<void> {
  await assertFeature("site.live_chat");
  await enforce(messageLimits(meta));
  await db.transaction(async (tx) => {
    const chat = await activeVisitorChat(meta.tokenHash, tx);
    if (!chat) throw new ActionError("This chat has ended.", { code: "ended" });
    await tx.insert(liveChatMessages).values({ chatId: chat.id, sender: "visitor", body: message });
    await tx.update(liveChats).set({ lastVisitorMessageAt: now, updatedAt: now }).where(eq(liveChats.id, chat.id));
  });
}

/** The visitor ends the chat (kept for staff until the purge). */
export async function closeVisitorChat(meta: VisitorMeta, now: Date = new Date()): Promise<void> {
  await assertFeature("site.live_chat");
  await db.transaction(async (tx) => {
    const chat = await activeVisitorChat(meta.tokenHash, tx);
    if (!chat) return;
    await tx.update(liveChats).set({ status: "closed", closedAt: now, closedByUserId: null, closedReason: "visitor_closed", updatedAt: now }).where(eq(liveChats.id, chat.id));
    await addSystemLine(tx, chat.id, "closed_by_visitor");
    await audit({ action: "live_chat.closed", entityType: "live_chat", entityId: chat.id, actorType: "anonymous", actorUserId: null, metadata: { reason: "visitor_closed" }, tx });
  });
}

/** Seen ticks for staff: the visitor's window fetched messages after the last staff message. */
export async function markVisitorSeen(tokenHash: string, now: Date = new Date()): Promise<void> {
  await db
    .update(liveChats)
    .set({ visitorSeenAt: now })
    .where(
      and(
        eq(liveChats.visitorTokenHash, tokenHash),
        ne(liveChats.status, "closed"),
        or(isNull(liveChats.visitorSeenAt), sql`${liveChats.lastStaffMessageAt} > ${liveChats.visitorSeenAt}`),
      ),
    );
}

// ---------------------------------------------------------------------------
// Staff (Command Centre)
// ---------------------------------------------------------------------------

async function assertManage(ctx: StaffContext): Promise<void> {
  await assertFeature("site.live_chat");
  if (!staffCan(ctx, LIVE_CHAT_MANAGE_PERMISSION)) throw new ActionError("You do not have permission to answer website chats.", { code: "forbidden" });
}

async function lockChat(tx: DbOrTx, id: string): Promise<ChatRow> {
  const [row] = await tx.select().from(liveChats).where(eq(liveChats.id, id)).for("update").limit(1);
  if (!row) throw new ActionError("This chat no longer exists.", { code: "not_found" });
  return row;
}

function assertNotClosed(chat: ChatRow): void {
  if (chat.status === "closed") throw new ActionError("This chat is closed.");
}

/** A staff reply. The chat becomes open, and it is assigned to the writer when nobody has it yet. */
export async function replyToLiveChat(ctx: StaffContext, input: LiveChatReplyInput, now: Date = new Date()): Promise<void> {
  await assertManage(ctx);
  await db.transaction(async (tx) => {
    const chat = await lockChat(tx, input.id);
    assertNotClosed(chat);
    await tx.insert(liveChatMessages).values({ chatId: chat.id, sender: "staff", staffUserId: ctx.user.id, body: input.body });
    await tx
      .update(liveChats)
      .set({ status: "open", lastStaffMessageAt: now, staffSeenAt: now, assignedUserId: chat.assignedUserId ?? ctx.user.id, updatedAt: now })
      .where(eq(liveChats.id, chat.id));
    await audit({ action: "live_chat.replied", entityType: "live_chat", entityId: chat.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: chat.code, first: chat.status === "waiting" }, tx });
  });
}

/** "Suggest WhatsApp" / "Suggest a call back": a fixed line the visitor sees with a button. */
export async function suggestOfflineHelp(ctx: StaffContext, input: LiveChatSuggestInput, now: Date = new Date()): Promise<void> {
  await assertManage(ctx);
  if (input.kind === "call_back" && (await featureOff("site.callbacks"))) throw new ActionError("Call-back requests are switched off in Settings, Modules.");
  await db.transaction(async (tx) => {
    const chat = await lockChat(tx, input.id);
    assertNotClosed(chat);
    await addSystemLine(tx, chat.id, input.kind === "whatsapp" ? "suggest_whatsapp" : "suggest_call_back");
    await tx.update(liveChats).set({ updatedAt: now }).where(eq(liveChats.id, chat.id));
    await audit({ action: "live_chat.suggested", entityType: "live_chat", entityId: chat.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { kind: input.kind }, tx });
  });
}

export async function closeLiveChat(ctx: StaffContext, input: LiveChatCloseInput, now: Date = new Date()): Promise<void> {
  await assertManage(ctx);
  await db.transaction(async (tx) => {
    const chat = await lockChat(tx, input.id);
    assertNotClosed(chat);
    await tx.update(liveChats).set({ status: "closed", closedAt: now, closedByUserId: ctx.user.id, closedReason: input.reason, updatedAt: now }).where(eq(liveChats.id, chat.id));
    await addSystemLine(tx, chat.id, "closed_by_staff");
    await audit({ action: "live_chat.closed", entityType: "live_chat", entityId: chat.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { reason: input.reason }, tx });
  });
}

export async function assignLiveChatToMe(ctx: StaffContext, id: string, now: Date = new Date()): Promise<void> {
  await assertManage(ctx);
  await db.transaction(async (tx) => {
    const chat = await lockChat(tx, id);
    assertNotClosed(chat);
    if (chat.assignedUserId === ctx.user.id) return;
    await tx.update(liveChats).set({ assignedUserId: ctx.user.id, updatedAt: now }).where(eq(liveChats.id, id));
    await audit({ action: "live_chat.assigned", entityType: "live_chat", entityId: id, actorUserId: ctx.user.id, actorType: "staff", metadata: { assignedUserId: ctx.user.id }, tx });
  });
}

/** The "Available for chat" switch. Turning it on also counts as being in the inbox now. */
export async function setChatAvailability(ctx: StaffContext, available: boolean, now: Date = new Date()): Promise<void> {
  await assertManage(ctx);
  await db
    .insert(liveChatAgents)
    .values({ userId: ctx.user.id, available, lastSeenAt: now })
    .onConflictDoUpdate({ target: liveChatAgents.userId, set: { available, lastSeenAt: now, updatedAt: now } });
  await audit({ action: "live_chat.availability_set", entityType: "user", entityId: ctx.user.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { available } });
}

/** The inbox is open: keeps an available staff member counted (presence window in Settings). */
export async function touchChatPresence(ctx: StaffContext, now: Date = new Date()): Promise<void> {
  if (!staffCan(ctx, LIVE_CHAT_MANAGE_PERMISSION)) return;
  await db.update(liveChatAgents).set({ lastSeenAt: now }).where(eq(liveChatAgents.userId, ctx.user.id));
}

/**
 * A staff member who can answer opened the chat: its visitor messages so far are read. A read-only viewer
 * (support.view only) leaves the "New message" marker for the people who reply.
 */
export async function markLiveChatSeen(ctx: StaffContext, id: string, now: Date = new Date()): Promise<void> {
  if (!staffCan(ctx, LIVE_CHAT_MANAGE_PERMISSION)) return;
  await db.update(liveChats).set({ staffSeenAt: now }).where(and(eq(liveChats.id, id), ne(liveChats.status, "closed")));
}

/** The visitor's number, logged (support.view + candidates.view_contact). */
export async function revealLiveChatPhone(ctx: StaffContext, id: string): Promise<string> {
  await assertFeature("site.live_chat");
  if (!staffCan(ctx, [LIVE_CHAT_VIEW_PERMISSION, "candidates.view_contact"])) throw new ActionError("You do not have permission to see contact details.", { code: "forbidden" });
  const [row] = await db.select({ phone: liveChats.visitorPhone }).from(liveChats).where(eq(liveChats.id, id)).limit(1);
  if (!row?.phone) throw new ActionError("This chat has no phone number.", { code: "not_found" });
  await logDataAccess({ actorUserId: ctx.user.id, subjectType: "live_chat", subjectId: id, dataCategory: "contact", accessType: "reveal", reason: "website chat: number the visitor shared to be contacted" });
  await audit({ action: "live_chat.phone_revealed", entityType: "live_chat", entityId: id, actorUserId: ctx.user.id, actorType: "staff" });
  return row.phone;
}

// ---------------------------------------------------------------------------
// Daily task (runs while the switch is off too: privacy deletion)
// ---------------------------------------------------------------------------

/** Closes chats with no message for a day (as no reply) and deletes closed chats after live_chat.keep_days. */
export async function purgeLiveChats(now: Date = new Date()): Promise<{ closed: number; deleted: number; keepDays: number }> {
  const idleBefore = new Date(now.getTime() - LIVE_CHAT_IDLE_HOURS * 60 * 60 * 1000);
  const lastMessage = sql`greatest(${liveChats.createdAt}, coalesce(${liveChats.lastVisitorMessageAt}, ${liveChats.createdAt}), coalesce(${liveChats.lastStaffMessageAt}, ${liveChats.createdAt}))`;
  const reason: LiveChatCloseReason = "no_reply";
  let closed = 0;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const due = await db
      .select({ id: liveChats.id })
      .from(liveChats)
      .where(and(ne(liveChats.status, "closed"), sql`${lastMessage} < ${idleBefore}`))
      .limit(BATCH);
    if (!due.length) break;
    await db.transaction(async (tx) => {
      const rows = await tx
        .update(liveChats)
        .set({ status: "closed", closedAt: now, closedByUserId: null, closedReason: reason, updatedAt: now })
        .where(and(inArray(liveChats.id, due.map((r) => r.id)), ne(liveChats.status, "closed")))
        .returning({ id: liveChats.id });
      if (rows.length) await tx.insert(liveChatMessages).values(rows.map((r) => ({ chatId: r.id, sender: "system" as const, body: "closed_idle" satisfies LiveChatSystemLine })));
      closed += rows.length;
    });
    if (due.length < BATCH) break;
  }
  if (closed) await audit({ action: "live_chat.idle_closed", entityType: "live_chat", actorType: "system", metadata: { count: closed, idleHours: LIVE_CHAT_IDLE_HOURS } });

  const keepDays = clampKeepDays(await getSetting("live_chat.keep_days"));
  const deleteBefore = new Date(now.getTime() - keepDays * DAY_MS);
  let deleted = 0;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const due = await db
      .select({ id: liveChats.id })
      .from(liveChats)
      .where(and(eq(liveChats.status, "closed"), lt(liveChats.closedAt, deleteBefore)))
      .limit(BATCH);
    if (!due.length) break;
    // Messages go with the chat (on delete cascade).
    const rows = await db
      .delete(liveChats)
      .where(and(inArray(liveChats.id, due.map((r) => r.id)), eq(liveChats.status, "closed")))
      .returning({ id: liveChats.id });
    deleted += rows.length;
    if (due.length < BATCH) break;
  }
  if (deleted) await audit({ action: "live_chat.retention_deleted", entityType: "live_chat", actorType: "system", metadata: { count: deleted, keepDays } });
  return { closed, deleted, keepDays };
}
