import type { LiveChatCloseReason, LiveChatLocale, LiveChatSender, LiveChatStatus } from "@/db/schema/live-chats";

import type { LiveChatAvailability } from "./rules";

/** One message as the visitor's window gets it (no staff names). */
export type VisitorChatMessage = { id: string; sender: LiveChatSender; body: string; at: string };

/** GET /api/v1/chat: availability now, and the visitor's latest chat with the messages after the cursor. */
export type VisitorChatState = {
  availability: LiveChatAvailability;
  chat: { code: string; status: LiveChatStatus; closedReason: LiveChatCloseReason | null; messages: VisitorChatMessage[] } | null;
  /** Pass as `after` on the next poll. */
  cursor: string | null;
};

/** Error codes of the chat API (the window translates them). */
export type ChatApiErrorCode = "off" | "cross_site" | "invalid" | "rate_limited" | "closed" | "ended" | "generic";

export type LiveChatListItem = {
  id: string;
  code: string;
  status: LiveChatStatus;
  visitorName: string | null;
  hasPhone: boolean;
  locale: LiveChatLocale;
  pagePath: string | null;
  assigneeName: string | null;
  assignedToMe: boolean;
  unread: boolean;
  lastVisitorMessageAt: Date | null;
  lastStaffMessageAt: Date | null;
  closedReason: LiveChatCloseReason | null;
  closedAt: Date | null;
  createdAt: Date;
};

export type LiveChatDetailMessage = { id: string; sender: LiveChatSender; body: string; staffUserId: string | null; staffName: string | null; createdAt: Date };

export type LiveChatDetail = LiveChatListItem & {
  phoneMasked: string | null;
  consentToContact: boolean;
  privacyNoticeVersion: string | null;
  staffSeenAt: Date | null;
  visitorSeenAt: Date | null;
  closedByName: string | null;
  messages: LiveChatDetailMessage[];
};

/** Labels of the visitor window, in the visitor's language (built on the server, passed as props). */
export type LiveChatLabels = Record<
  | "open"
  | "close"
  | "title"
  | "people"
  | "greeting"
  | "online"
  | "away"
  | "awayNoHelp"
  | "closed"
  | "closedNoHelp"
  | "loading"
  | "offlineTitle"
  | "whatsapp"
  | "callback"
  | "newTab"
  | "hours"
  | "message"
  | "name"
  | "consent"
  | "phone"
  | "phoneHint"
  | "start"
  | "sending"
  | "privacy"
  | "privacyLink"
  | "noFee"
  | "conversation"
  | "you"
  | "office"
  | "newMessage"
  | "waiting"
  | "composer"
  | "counter"
  | "send"
  | "end"
  | "ended"
  | "newChat"
  | "suggest_whatsapp"
  | "suggest_call_back"
  | "closed_by_staff"
  | "closed_by_visitor"
  | "closed_idle"
  | "errMessage"
  | "errName"
  | "errPhone"
  | "errConsent"
  | "errRateLimited"
  | "errClosed"
  | "errEnded"
  | "errOff"
  | "errGeneric",
  string
>;

/** What the server host gives the client window. */
export type LiveChatClientConfig = {
  locale: LiveChatLocale;
  labels: LiveChatLabels;
  pollSeconds: number;
  /** Offer WhatsApp and a call back while nobody is available (site.live_chat_offline_help). */
  offerOfflineHelp: boolean;
  /** WhatsApp link (CMS number) with a short opening message. */
  whatsappHref: string;
  /** Call-back page in the visitor's language (the window adds ?from=); null while site.callbacks is off. */
  callbackHref: string | null;
  /** Office hours link while site.live_chat_hours is on. */
  hoursHref: string | null;
  privacyHref: string;
  messageMax: number;
  nameMax: number;
  /** Raise the button above the floating WhatsApp button. */
  aboveWhatsapp: boolean;
};
