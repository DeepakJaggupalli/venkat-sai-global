"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { LIVE_CHAT_ADMIN_PATH, LIVE_CHAT_CLOSE_REASON_LABELS, LIVE_CHAT_MANAGE_PERMISSION, LIVE_CHAT_VIEW_PERMISSION, liveChatAdminHref } from "./rules";
import { liveChatAvailabilitySchema, liveChatCloseSchema, liveChatIdSchema, liveChatReplySchema, liveChatSuggestSchema } from "./schemas";
import { assignLiveChatToMe, closeLiveChat, replyToLiveChat, revealLiveChatPhone, setChatAvailability, suggestOfflineHelp } from "./service";

/**
 * Website chat inbox actions (/admin/chat). Each checks the switch and the permission, then calls the service, which
 * checks both again and re-reads the chat. The visitor side is the Route Handler /api/v1/chat.
 */

async function guard(permission: typeof LIVE_CHAT_MANAGE_PERMISSION | typeof LIVE_CHAT_VIEW_PERMISSION = LIVE_CHAT_MANAGE_PERMISSION) {
  await assertFeature("site.live_chat");
  return requireStaff(permission);
}

function revalidate(id?: string): void {
  revalidatePath(LIVE_CHAT_ADMIN_PATH);
  if (id) revalidatePath(liveChatAdminHref(id));
}

export const replyToLiveChatAction = createFormAction(liveChatReplySchema, async (input) => {
  const ctx = await guard();
  await replyToLiveChat(ctx, input);
  revalidate(input.id);
  return ok(undefined, "Reply sent");
});

export const suggestOfflineHelpAction = createAction(liveChatSuggestSchema, async (input) => {
  const ctx = await guard();
  await suggestOfflineHelp(ctx, input);
  revalidate(input.id);
  return ok(undefined, input.kind === "whatsapp" ? "WhatsApp suggested" : "Call back suggested");
});

export const closeLiveChatAction = createFormAction(liveChatCloseSchema, async (input) => {
  const ctx = await guard();
  await closeLiveChat(ctx, input);
  revalidate(input.id);
  return ok(undefined, `Chat closed: ${LIVE_CHAT_CLOSE_REASON_LABELS[input.reason]}`);
});

export const assignLiveChatToMeAction = createAction(liveChatIdSchema, async ({ id }) => {
  const ctx = await guard();
  await assignLiveChatToMe(ctx, id);
  revalidate(id);
  return ok(undefined, "Assigned to you");
});

export const setChatAvailabilityAction = createAction(liveChatAvailabilitySchema, async ({ available }) => {
  const ctx = await guard();
  await setChatAvailability(ctx, available);
  revalidate();
  return ok(undefined, available ? "You are available for chat" : "You are not available for chat");
});

export const revealLiveChatPhoneAction = createAction(liveChatIdSchema, async ({ id }) => {
  const ctx = await guard(LIVE_CHAT_VIEW_PERMISSION);
  return ok({ value: await revealLiveChatPhone(ctx, id) });
});
