import { LIVE_CHAT_PAGE_MAX, LIVE_CHAT_STATUSES, type LiveChatCloseReason, type LiveChatStatus } from "@/db/schema/live-chats";

/**
 * Pure rules of the website chat (client-safe): who counts as available, limits, paths, the fixed system lines and the
 * English labels of the Command Centre. People only: nothing here writes a reply.
 */

export const LIVE_CHAT_ADMIN_PATH = "/admin/chat";
export const LIVE_CHAT_API_PATH = "/api/v1/chat";
export const LIVE_CHAT_CLOSE_API_PATH = "/api/v1/chat/close";

/** Reading the inbox; replying, closing, assigning and the availability switch need the manage permission. */
export const LIVE_CHAT_VIEW_PERMISSION = "support.view" as const;
export const LIVE_CHAT_MANAGE_PERMISSION = "support.manage" as const;

/** Visitor cookie: a random token (only its hash is stored), sent to the chat API only. */
export const LIVE_CHAT_COOKIE = "vsg_chat";
export const LIVE_CHAT_COOKIE_DAYS = 30;
export const LIVE_CHAT_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** Rate limits (fixed windows). The address limits are looser: many phones share one address on mobile networks. */
export const LIVE_CHAT_LIMITS = {
  windowSeconds: 10 * 60,
  startsPerToken: 1,
  startsPerIp: 5,
  messagesPerToken: 20,
  messagesPerIp: 60,
  pollsPerIpPerMinute: 60,
} as const;

/** Chats with no message for this long are closed by the daily task. */
export const LIVE_CHAT_IDLE_HOURS = 24;
/** At most this many messages are returned per request (oldest first). */
export const LIVE_CHAT_MESSAGES_PAGE = 200;

export const LIVE_CHAT_GREETING_MAX = 200;

export function clampPresenceMinutes(value: number | null | undefined): number {
  return clampInt(value, 1, 30, 5);
}

export function clampPollSeconds(value: number | null | undefined): number {
  return clampInt(value, 5, 60, 10);
}

export function clampKeepDays(value: number | null | undefined): number {
  return clampInt(value, 7, 365, 90);
}

function clampInt(value: number | null | undefined, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** online = a staff member is available · away = nobody available (a message can be left) · closed = outside office hours. */
export const LIVE_CHAT_AVAILABILITY = ["online", "away", "closed"] as const;
export type LiveChatAvailability = (typeof LIVE_CHAT_AVAILABILITY)[number];

/**
 * Availability now. A staff member counts while their "Available for chat" switch is on and the inbox was open within
 * the presence window. With office hours in use (site.live_chat_hours and hours set), outside them the chat is closed
 * for new chats whatever the staff switches say.
 */
export function chatAvailability(input: {
  agents: readonly { available: boolean; lastSeenAt: Date | null }[];
  now: Date;
  presenceMinutes: number;
  /** null = office hours not in use; otherwise whether the office is open now. */
  officeOpen: boolean | null;
}): LiveChatAvailability {
  if (input.officeOpen === false) return "closed";
  const since = input.now.getTime() - clampPresenceMinutes(input.presenceMinutes) * 60_000;
  return input.agents.some((a) => a.available && a.lastSeenAt && a.lastSeenAt.getTime() >= since) ? "online" : "away";
}

/** Website path without query or fragment, or null when it is not a plain site path. */
export function safePagePath(value: string | null | undefined): string | null {
  if (!value) return null;
  const path = value.split(/[?#]/)[0]!.trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.length > LIVE_CHAT_PAGE_MAX) return null;
  return path;
}

/**
 * Fixed system lines, stored as these keys in live_chat_messages.body and shown in the reader's language (the visitor
 * window translates them; the inbox shows the English labels). Suggestion lines carry a WhatsApp or call-back button.
 */
export const LIVE_CHAT_SYSTEM_LINES = ["suggest_whatsapp", "suggest_call_back", "closed_by_staff", "closed_by_visitor", "closed_idle"] as const;
export type LiveChatSystemLine = (typeof LIVE_CHAT_SYSTEM_LINES)[number];

export function isSystemLine(value: string): value is LiveChatSystemLine {
  return (LIVE_CHAT_SYSTEM_LINES as readonly string[]).includes(value);
}

export const LIVE_CHAT_SYSTEM_LABELS: Record<LiveChatSystemLine, string> = {
  suggest_whatsapp: "Suggested continuing on WhatsApp (the visitor sees a WhatsApp button)",
  suggest_call_back: "Suggested a call back (the visitor sees a Request a call back button)",
  closed_by_staff: "Chat closed by the office",
  closed_by_visitor: "The visitor ended the chat",
  closed_idle: "Closed automatically: no message for a day",
};

export const LIVE_CHAT_TABS = LIVE_CHAT_STATUSES;
export type LiveChatTab = LiveChatStatus;

export const LIVE_CHAT_TAB_LABELS: Record<LiveChatStatus, string> = { waiting: "Waiting", open: "Open", closed: "Closed" };

export const LIVE_CHAT_CLOSE_REASON_LABELS: Record<LiveChatCloseReason, string> = {
  answered: "Answered",
  moved_to_whatsapp: "Moved to WhatsApp",
  moved_to_call_back: "Moved to a call back",
  no_reply: "No reply from the visitor",
  spam: "Spam or abuse",
  visitor_closed: "Ended by the visitor",
};

/** Reasons staff can choose (the visitor's own close is recorded by the visitor window). */
export const LIVE_CHAT_STAFF_CLOSE_REASONS = ["answered", "moved_to_whatsapp", "moved_to_call_back", "no_reply", "spam"] as const satisfies readonly LiveChatCloseReason[];

export const LIVE_CHAT_LOCALE_LABELS: Record<string, string> = { en: "English", hi: "Hindi", te: "Telugu" };

export function liveChatAdminHref(id: string): string {
  return `${LIVE_CHAT_ADMIN_PATH}/${id}`;
}

/** Unread for staff: a visitor message after the last time a staff member opened the chat. */
export function isUnreadForStaff(chat: { lastVisitorMessageAt: Date | null; staffSeenAt: Date | null }): boolean {
  if (!chat.lastVisitorMessageAt) return false;
  return !chat.staffSeenAt || chat.lastVisitorMessageAt > chat.staffSeenAt;
}

/** The last message time of a chat (for idle closing), or its start. */
export function lastActivity(chat: { createdAt: Date; lastVisitorMessageAt: Date | null; lastStaffMessageAt: Date | null }): Date {
  const times = [chat.createdAt, chat.lastVisitorMessageAt, chat.lastStaffMessageAt].filter((d): d is Date => d instanceof Date);
  return new Date(Math.max(...times.map((d) => d.getTime())));
}
