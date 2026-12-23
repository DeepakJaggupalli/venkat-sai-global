import "server-only";

import { ActionError } from "@/lib/actions";
import { randomToken } from "@/lib/crypto";
import { absoluteUrl } from "@/lib/env";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";

import { cleanTelegramText, telegramCall, type BotInfo, type WebhookInfo } from "./api";
import { clearBotCredentials, loadBotCredentials, saveBotCredentials } from "./credentials";

/**
 * Connecting and disconnecting the job alerts bot (settings.manage). Connecting checks the token with getMe, makes a
 * new random webhook secret and points the bot's webhook at /api/v1/telegram/webhook; only then are the values saved
 * (encrypted). The audit rows never carry the token, the secret or anything Telegram returned.
 */

export const TELEGRAM_WEBHOOK_PATH = "/api/v1/telegram/webhook";
const ALLOWED_UPDATES = ["message", "callback_query"];

function assertCanManage(ctx: StaffContext): void {
  if (!staffCan(ctx, "settings.manage")) throw new ActionError("Connecting the bot needs the Manage settings permission.", { code: "forbidden" });
}

export async function connectBot(ctx: StaffContext, botToken: string): Promise<{ botUsername: string }> {
  assertCanManage(ctx);
  const token = botToken.trim();
  const me = await telegramCall<BotInfo>(token, "getMe");
  if (!me.ok) {
    if (me.kind === "network") throw new ActionError("Telegram did not answer in time. Try again in a few minutes.");
    throw new ActionError(me.status === 401 || me.status === 404 ? "Telegram does not know this token. Copy the token again from @BotFather." : `Telegram refused the token: ${me.description || `error ${me.status}`}`);
  }
  const botUsername = me.result.username?.trim();
  if (!botUsername) throw new ActionError("This token does not belong to a bot with a username.");

  const secret = randomToken(32);
  const hook = await telegramCall<boolean>(token, "setWebhook", {
    url: absoluteUrl(TELEGRAM_WEBHOOK_PATH),
    secret_token: secret,
    allowed_updates: ALLOWED_UPDATES,
    drop_pending_updates: true,
  });
  if (!hook.ok) {
    if (hook.kind === "network") throw new ActionError("Telegram did not answer in time. Try again in a few minutes.");
    throw new ActionError(`Telegram could not use our website address for the bot (it must be a public https address): ${hook.description || `error ${hook.status}`}`);
  }

  await saveBotCredentials({ botToken: token, secret, botUsername }, ctx.user.id);
  await audit({ action: "telegram_alerts.bot_connected", entityType: "telegram_bot" });
  return { botUsername };
}

/** Removes the webhook (best effort) and forgets the saved values. Subscribers are kept for a later reconnection. */
export async function disconnectBot(ctx: StaffContext): Promise<void> {
  assertCanManage(ctx);
  const credentials = await loadBotCredentials();
  if (credentials) await telegramCall(credentials.botToken, "deleteWebhook", {});
  await clearBotCredentials(ctx.user.id);
  await audit({ action: "telegram_alerts.bot_disconnected", entityType: "telegram_bot" });
}

export type BotStatus =
  | { connected: false }
  | {
      connected: true;
      botUsername: string;
      /** ok = Telegram sends updates to our address; other = the address differs; unknown = Telegram did not answer. */
      webhook: "ok" | "other" | "unknown";
      pendingUpdates: number;
      lastError: { message: string; at: Date } | null;
    };

/** The page's state line: the bot's public username and Telegram's own view of the webhook (never the token). */
export async function loadBotStatus(): Promise<BotStatus> {
  const credentials = await loadBotCredentials();
  if (!credentials) return { connected: false };
  const info = await telegramCall<WebhookInfo>(credentials.botToken, "getWebhookInfo");
  if (!info.ok) return { connected: true, botUsername: credentials.botUsername, webhook: "unknown", pendingUpdates: 0, lastError: null };
  const lastError =
    info.result.last_error_message && info.result.last_error_date
      ? { message: cleanTelegramText(info.result.last_error_message, credentials.botToken), at: new Date(info.result.last_error_date * 1000) }
      : null;
  return {
    connected: true,
    botUsername: credentials.botUsername,
    webhook: info.result.url === absoluteUrl(TELEGRAM_WEBHOOK_PATH) ? "ok" : "other",
    pendingUpdates: info.result.pending_update_count ?? 0,
    lastError,
  };
}
