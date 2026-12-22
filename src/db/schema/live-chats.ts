/**
 * Live chat with the office (site.live_chat): people only, no automatic replies. Layer 65, after core (users);
 * imports nothing from a later layer.
 *
 * A website visitor opens the chat button and writes; staff answer from the Command Centre inbox (/admin/chat). The
 * visitor is known only by a random token kept in the vsg_chat cookie (stored here as a hash), plus the optional
 * first name and phone number they choose to give (phone only with consent to be contacted). When no staff member is
 * available the chat offers WhatsApp and a call back instead (site.live_chat_offline_help). Staff availability is
 * live_chat_agents (an "Available for chat" switch and the last time the inbox was open). `ipHash` only, never the
 * raw IP. A daily task closes chats left idle and deletes closed chats after live_chat.keep_days.
 */
import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAtOnly, pk, timestamps, tstz } from "./_shared";
import { users } from "./core";

/** waiting = no staff reply yet · open = a staff member replied · closed = finished (kept until the purge). */
export const LIVE_CHAT_STATUSES = ["waiting", "open", "closed"] as const;
export type LiveChatStatus = (typeof LIVE_CHAT_STATUSES)[number];

/** visitor = the website visitor · staff = a staff member · system = a fixed note (chat closed, moved to WhatsApp). */
export const LIVE_CHAT_SENDERS = ["visitor", "staff", "system"] as const;
export type LiveChatSender = (typeof LIVE_CHAT_SENDERS)[number];

/** Languages of the chat labels (the People Portal languages; Odia and Arabic visitors see English). */
export const LIVE_CHAT_LOCALES = ["en", "hi", "te"] as const;
export type LiveChatLocale = (typeof LIVE_CHAT_LOCALES)[number];

/** Why a chat was closed (labels in src/modules/live-chat). */
export const LIVE_CHAT_CLOSE_REASONS = ["answered", "moved_to_whatsapp", "moved_to_call_back", "no_reply", "spam", "visitor_closed"] as const;
export type LiveChatCloseReason = (typeof LIVE_CHAT_CLOSE_REASONS)[number];

export const LIVE_CHAT_MESSAGE_MAX = 1000;
export const LIVE_CHAT_NAME_MAX = 80;
export const LIVE_CHAT_PAGE_MAX = 200;

export const liveChats = pgTable(
  "live_chats",
  {
    id: pk(),
    /** Human reference for staff (nextCode). */
    code: text().notNull(),
    /** hmacToken of the random visitor token in the vsg_chat cookie; never the token itself. */
    visitorTokenHash: text().notNull(),
    visitorName: text(),
    /** E.164, optional; only with consentToContact. */
    visitorPhone: text(),
    locale: text({ enum: LIVE_CHAT_LOCALES }).notNull().default("en"),
    /** Website path the chat was started from (no query string). */
    pagePath: text(),
    status: text({ enum: LIVE_CHAT_STATUSES }).notNull().default("waiting"),
    assignedUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    consentToContact: boolean().notNull().default(false),
    privacyNoticeVersion: text(),
    ipHash: text(),
    lastVisitorMessageAt: tstz(),
    lastStaffMessageAt: tstz(),
    /** Last time a staff member opened the chat (unread = a visitor message after it). */
    staffSeenAt: tstz(),
    /** Last time the visitor's window fetched the messages (seen ticks for staff). */
    visitorSeenAt: tstz(),
    closedAt: tstz(),
    closedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    closedReason: text({ enum: LIVE_CHAT_CLOSE_REASONS }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("live_chats_code_uq").on(t.code),
    index("live_chats_visitor_idx").on(t.visitorTokenHash, t.createdAt),
    index("live_chats_status_idx").on(t.status, t.updatedAt),
    index("live_chats_assigned_idx").on(t.assignedUserId),
    index("live_chats_closed_by_idx").on(t.closedByUserId),
    // Purge task: closed chats by age.
    index("live_chats_closed_at_idx").on(t.closedAt).where(sql`${t.status} = 'closed'`),
    check("live_chats_name_chk", sql`${t.visitorName} is null or (btrim(${t.visitorName}) <> '' and char_length(${t.visitorName}) <= 80)`),
    check("live_chats_phone_chk", sql`${t.visitorPhone} is null or ${t.visitorPhone} ~ '^[+][1-9][0-9]{6,14}$'`),
    check("live_chats_phone_consent_chk", sql`${t.visitorPhone} is null or ${t.consentToContact}`),
    check("live_chats_page_chk", sql`${t.pagePath} is null or (${t.pagePath} ~ '^/' and char_length(${t.pagePath}) <= 200)`),
    check("live_chats_closed_chk", sql`(${t.status} = 'closed') = (${t.closedAt} is not null)`),
  ],
);

export const liveChatMessages = pgTable(
  "live_chat_messages",
  {
    id: pk(),
    chatId: uuid()
      .notNull()
      .references(() => liveChats.id, { onDelete: "cascade" }),
    sender: text({ enum: LIVE_CHAT_SENDERS }).notNull(),
    /** The staff member who wrote it (sender staff); null for visitor and system lines or once the user is deleted. */
    staffUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Plain text (rendered escaped). */
    body: text().notNull(),
    ...createdAtOnly,
  },
  (t) => [
    index("live_chat_messages_chat_idx").on(t.chatId, t.createdAt),
    index("live_chat_messages_staff_idx").on(t.staffUserId),
    check("live_chat_messages_body_chk", sql`btrim(${t.body}) <> '' and char_length(${t.body}) <= 1000`),
  ],
);

/** Staff availability for chat: the switch in the inbox and the last time the inbox was open (presence window in Settings). */
export const liveChatAgents = pgTable("live_chat_agents", {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  available: boolean().notNull().default(false),
  lastSeenAt: tstz(),
  ...timestamps,
});

export type LiveChatRow = typeof liveChats.$inferSelect;
export type LiveChatMessageRow = typeof liveChatMessages.$inferSelect;
export type LiveChatAgentRow = typeof liveChatAgents.$inferSelect;
