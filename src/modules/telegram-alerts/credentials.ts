import "server-only";

import { encryptField, tryDecryptField } from "@/lib/crypto";
import { logger } from "@/lib/logger";
import { getSetting, setSetting } from "@/modules/settings";

/**
 * The bot's secrets: one encrypted setting (telegram_alerts.bot_credentials, group "Telegram alerts secrets", which
 * the generic settings form refuses; "" = no bot). Written only by connectBot / disconnectBot (service.ts). Values
 * never leave the server: no logging, no audit metadata, nothing sent to the browser except the bot's public username.
 */

const SETTING = "telegram_alerts.bot_credentials";

export type TelegramBotCredentials = {
  botToken: string;
  /** Webhook secret_token: Telegram sends it back in x-telegram-bot-api-secret-token. */
  secret: string;
  /** Public username of the bot (without @), for the t.me link. */
  botUsername: string;
};

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** The connected bot, or null (not connected, or a value that cannot be read). */
export async function loadBotCredentials(): Promise<TelegramBotCredentials | null> {
  const payload = await getSetting(SETTING);
  if (!payload) return null;
  const json = tryDecryptField(payload);
  if (!json) {
    logger.warn("Telegram job alerts bot credentials could not be decrypted");
    return null;
  }
  try {
    const raw = JSON.parse(json) as Record<string, unknown>;
    const botToken = str(raw.botToken);
    const secret = str(raw.secret);
    const botUsername = str(raw.botUsername);
    return botToken && secret && botUsername ? { botToken, secret, botUsername } : null;
  } catch {
    return null;
  }
}

export async function saveBotCredentials(value: TelegramBotCredentials, updatedByUserId: string): Promise<void> {
  await setSetting(SETTING, encryptField(JSON.stringify(value)), updatedByUserId);
}

export async function clearBotCredentials(updatedByUserId: string): Promise<void> {
  await setSetting(SETTING, "", updatedByUserId);
}
