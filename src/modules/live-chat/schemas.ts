import { z } from "zod";

import { LIVE_CHAT_LOCALES, LIVE_CHAT_MESSAGE_MAX, LIVE_CHAT_NAME_MAX } from "@/db/schema/live-chats";
import { sp, type SearchParams } from "@/lib/http";
import { f } from "@/lib/validation";

import { LIVE_CHAT_STAFF_CLOSE_REASONS, LIVE_CHAT_TABS, safePagePath } from "./rules";

/**
 * Schemas of the website chat (client-safe). Error texts are English codes for the Command Centre; the visitor window
 * maps the field names to its own translations.
 */

const messageBody = z
  .string({ error: "Write a message" })
  .trim()
  .min(1, "Write a message")
  .max(LIVE_CHAT_MESSAGE_MAX, `Keep the message under ${LIVE_CHAT_MESSAGE_MAX} characters`);

/** Visitor: first message of a new chat, with the optional name and (only with consent) phone number. */
export const chatStartSchema = z
  .object({
    action: z.literal("start"),
    message: messageBody,
    name: z
      .string()
      .trim()
      .max(LIVE_CHAT_NAME_MAX, "Shorten the name")
      .optional()
      .transform((v) => v || undefined),
    phone: f.optionalPhone(),
    consent: z.boolean().optional().default(false),
    locale: z.enum(LIVE_CHAT_LOCALES).catch("en"),
    pagePath: z
      .string()
      .max(500)
      .optional()
      .transform((v) => safePagePath(v) ?? undefined),
  })
  .superRefine((v, ctx) => {
    if (v.phone && !v.consent) ctx.addIssue({ code: "custom", path: ["consent"], message: "Agree to be contacted to share a number" });
  });
export type ChatStartInput = z.output<typeof chatStartSchema>;

/** Visitor: one more message in the open chat. */
export const chatSendSchema = z.object({ action: z.literal("send"), message: messageBody });
export type ChatSendInput = z.output<typeof chatSendSchema>;

export const chatPostSchema = z.discriminatedUnion("action", [chatStartSchema, chatSendSchema]);

/** Visitor poll: messages after this time (ISO), or every message. */
export const chatPollSchema = z.object({ after: z.iso.datetime({ offset: true }).optional().catch(undefined) });

// ---------------------------------------------------------------------------
// Staff (Command Centre)
// ---------------------------------------------------------------------------

export const liveChatIdSchema = z.object({ id: f.uuid() });

export const liveChatReplySchema = z.object({ id: f.uuid(), body: messageBody });
export type LiveChatReplyInput = z.output<typeof liveChatReplySchema>;

export const liveChatCloseSchema = z.object({ id: f.uuid(), reason: f.enumOf(LIVE_CHAT_STAFF_CLOSE_REASONS, "Choose why the chat is closed") });
export type LiveChatCloseInput = z.output<typeof liveChatCloseSchema>;

export const liveChatSuggestSchema = z.object({ id: f.uuid(), kind: z.enum(["whatsapp", "call_back"]) });
export type LiveChatSuggestInput = z.output<typeof liveChatSuggestSchema>;

export const liveChatAvailabilitySchema = z.object({ available: z.boolean() });

export function parseLiveChatTab(params: SearchParams | undefined): (typeof LIVE_CHAT_TABS)[number] | undefined {
  const parsed = z.enum(LIVE_CHAT_TABS).safeParse(sp(params, "tab"));
  return parsed.success ? parsed.data : undefined;
}
