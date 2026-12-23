import "server-only";

import { TELEGRAM_ALERT_LOCALES, type TelegramAlertLocale } from "@/db/schema/telegram-alerts";
import { DEFAULT_LOCALE, LOCALE_LABELS, translate } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { overrideT } from "@/modules/public-text/runtime";

/**
 * The bot's words (namespace worker-telegram, en/hi/te, server-side only; Hindi and Telugu await native-speaker
 * review). Bot messages are plain text in the subscriber's chosen language.
 */

export type TelegramT = (key: string, vars?: Record<string, string | number>) => string;

const NAMESPACE = "worker-telegram";

export function telegramT(locale: TelegramAlertLocale): TelegramT {
  const messages = MESSAGES[locale][NAMESPACE];
  const fallback = MESSAGES[DEFAULT_LOCALE][NAMESPACE];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

/** telegramT with the staff's changes from Website text (scope worker-telegram) on top; the code text while none. */
export async function loadTelegramT(locale: TelegramAlertLocale): Promise<TelegramT> {
  return overrideT(telegramT(locale), NAMESPACE, locale);
}

export function isTelegramLocale(value: unknown): value is TelegramAlertLocale {
  return typeof value === "string" && (TELEGRAM_ALERT_LOCALES as readonly string[]).includes(value);
}

/** The language a new chat is greeted in: its Telegram app language when that is Hindi or Telugu, else English. */
export function guessLocale(languageCode: string | undefined): TelegramAlertLocale {
  const base = languageCode?.toLowerCase().split("-")[0];
  return isTelegramLocale(base) ? base : DEFAULT_LOCALE;
}

/** Each language in its own script, for the language buttons. */
export function languageName(locale: TelegramAlertLocale): string {
  return LOCALE_LABELS[locale].label;
}

/** "stop" and /stop in any case, plus the stop words of every language ("stopWords", comma-separated). */
const STOP_WORDS: ReadonlySet<string> = new Set(
  ["stop", ...TELEGRAM_ALERT_LOCALES.flatMap((locale) => (MESSAGES[locale][NAMESPACE]?.stopWords ?? "").split(","))]
    .map((word) => word.trim().toLowerCase())
    .filter(Boolean),
);

export function isStopText(text: string): boolean {
  const value = text.trim().toLowerCase().replace(/^\//, "").replace(/@\w+$/, "").replace(/[.!।]+$/u, "").trim();
  return STOP_WORDS.has(value);
}
