import "server-only";

import { logger } from "@/lib/logger";

/**
 * The free Telegram Bot API (https://core.telegram.org/bots/api) for the job alerts bot. The bot token sits in the
 * request path: never log the URL, a request, a response object or an error that may carry it. Telegram's own error
 * text is kept only after the token is cut out of it, and kept short.
 */

const API_BASE = "https://api.telegram.org";
const TIMEOUT_MS = 15_000;
const ERROR_MAX = 300;

export type TelegramCallResult<T> =
  | { ok: true; result: T }
  | { ok: false; kind: "network" }
  | { ok: false; kind: "api"; status: number; description: string; retryAfter: number | null };

type TelegramResponse<T> = { ok?: boolean; result?: T; description?: string; error_code?: number; parameters?: { retry_after?: number } };

export type InlineButton = { text: string; callback_data: string };
export type InlineKeyboard = { inline_keyboard: InlineButton[][] };

export type BotInfo = { id: number; username?: string };
export type WebhookInfo = { url?: string; pending_update_count?: number; last_error_date?: number; last_error_message?: string };

/** Telegram's description without anything that could be the token, on one line, at most 300 characters. */
export function cleanTelegramText(text: string | undefined, token: string): string {
  const value = (text ?? "").split(token).join("[token]").replace(/\s+/g, " ").trim();
  return value.length > ERROR_MAX ? `${value.slice(0, ERROR_MAX - 1)}…` : value;
}

/** One Bot API call (POST, JSON). Never throws. */
export async function telegramCall<T>(token: string, method: string, body: Record<string, unknown> = {}): Promise<TelegramCallResult<T>> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    // Timeout or network failure: the error object may contain the URL (and so the token), so it is never logged.
    logger.warn("telegram-alerts: request failed", { method });
    return { ok: false, kind: "network" };
  }
  let data: TelegramResponse<T> | null = null;
  try {
    data = (await res.json()) as TelegramResponse<T>;
  } catch {
    data = null;
  }
  if (res.ok && data?.ok && data.result !== undefined) return { ok: true, result: data.result };
  const retryAfter = data?.parameters?.retry_after;
  return {
    ok: false,
    kind: "api",
    status: data?.error_code ?? res.status,
    description: cleanTelegramText(data?.description, token),
    retryAfter: typeof retryAfter === "number" && retryAfter > 0 ? retryAfter : null,
  };
}

/** A plain-English reason for a failed call (stored in telegram_alert_sends.error and shown to staff). */
export function telegramFailureText(failure: Exclude<TelegramCallResult<unknown>, { ok: true }>): string {
  if (failure.kind === "network") return "Telegram did not answer in time.";
  if (failure.status === 401) return "The bot token is wrong or was revoked. Connect the bot again with a new token from @BotFather.";
  if (failure.status === 403) return "The worker blocked the bot.";
  if (failure.status === 429) return "Telegram asked us to slow down.";
  return failure.description ? `Telegram refused it: ${failure.description}` : `Telegram refused it (error ${failure.status}).`;
}
