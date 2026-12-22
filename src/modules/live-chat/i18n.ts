import "server-only";

import type { LiveChatLocale } from "@/db/schema/live-chats";
import { DEFAULT_LOCALE, translate, type PublicLocale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import type { TFunction } from "@/i18n/server";

import { LIVE_CHAT_GREETING_MAX } from "./rules";
import type { LiveChatLabels } from "./types";

/**
 * Translator and labels of the website chat window (worker-chat namespace, server-side only). The public website
 * language picks it; Odia and Arabic visitors see English (en, hi and te only).
 */

export function chatLocaleOf(locale: PublicLocale): LiveChatLocale {
  return locale === "hi" || locale === "te" ? locale : "en";
}

export function chatT(locale: LiveChatLocale): TFunction {
  const messages = MESSAGES[locale]["worker-chat"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-chat"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

/** Every label of the window. A greeting set in Settings (English) replaces the standard one. */
export function liveChatLabels(t: TFunction, opts: { greeting: string; keepDays: number; messageMax: number }): LiveChatLabels {
  const custom = opts.greeting.trim().slice(0, LIVE_CHAT_GREETING_MAX);
  return {
    open: t("button.open"),
    close: t("button.close"),
    title: t("title"),
    people: t("people"),
    greeting: custom || t("greeting"),
    online: t("status.online"),
    away: t("status.away"),
    awayNoHelp: t("status.awayNoHelp"),
    closed: t("status.closed"),
    closedNoHelp: t("status.closedNoHelp"),
    loading: t("status.loading"),
    offlineTitle: t("offline.title"),
    whatsapp: t("offline.whatsapp"),
    callback: t("offline.callback"),
    newTab: t("offline.newTab"),
    hours: t("offline.hours"),
    message: t("start.message"),
    name: t("start.name"),
    consent: t("start.consent"),
    phone: t("start.phone"),
    phoneHint: t("start.phoneHint"),
    start: t("start.submit"),
    sending: t("start.sending"),
    privacy: t("privacy.line", { days: opts.keepDays }),
    privacyLink: t("privacy.link"),
    noFee: t("footer.noFee"),
    conversation: t("chat.conversation"),
    you: t("chat.you"),
    office: t("chat.office"),
    newMessage: t("chat.newMessage"),
    waiting: t("chat.waiting"),
    composer: t("composer.label"),
    counter: t("composer.counter", { max: opts.messageMax }),
    send: t("composer.send"),
    end: t("chat.end"),
    ended: t("chat.ended"),
    newChat: t("chat.newChat"),
    suggest_whatsapp: t("system.suggest_whatsapp"),
    suggest_call_back: t("system.suggest_call_back"),
    closed_by_staff: t("system.closed_by_staff"),
    closed_by_visitor: t("system.closed_by_visitor"),
    closed_idle: t("system.closed_idle"),
    errMessage: t("error.message", { max: opts.messageMax }),
    errName: t("error.name"),
    errPhone: t("error.phone"),
    errConsent: t("error.consent"),
    errRateLimited: t("error.rateLimited"),
    errClosed: t("error.closed"),
    errEnded: t("error.ended"),
    errOff: t("error.off"),
    errGeneric: t("error.generic"),
  };
}

/** Opening text of the WhatsApp link from the chat window. */
export function chatWhatsappMessage(t: TFunction): string {
  return t("offline.whatsappMessage");
}
