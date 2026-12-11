import "server-only";

import type { DisplayLabels, DisplayWords, DoorFormLabels, TicketLabels } from "@/components/walkin-queue/labels";
import { DEFAULT_LOCALE, LOCALES, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { resolveCheckinLocale } from "@/modules/checkins/i18n";

/**
 * Translations of the public token queue pages (catalogue `walkin-queue`, en/hi/te; Hindi and Telugu wording awaits
 * native-speaker review): the door page and the person's ticket follow `?lang=`, otherwise the saved language
 * (cookie); Odia and Arabic fall back to English, like /checkin. The waiting-room display shows all three languages
 * together. Client components get plain strings: functions cannot cross to the client.
 */

export function queueTranslator(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["walkin-queue"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["walkin-queue"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

export async function getQueueT(lang?: string | string[]): Promise<{ t: TFunction; locale: Locale }> {
  const locale = resolveCheckinLocale(lang, await getLocale());
  return { t: queueTranslator(locale), locale };
}

export function doorFormLabels(t: TFunction): DoorFormLabels {
  return {
    firstName: t("door.firstName"),
    phone: t("door.phone"),
    phoneHint: t("door.phoneHint"),
    consent: t("door.consent"),
    submit: t("door.submit"),
    sending: t("door.sending"),
    fieldErrors: { firstName: t("door.error.firstName"), phone: t("door.error.phone"), consent: t("door.error.consent") },
    errors: { door_closed: t("door.closed"), duplicate: t("door.duplicate"), rate_limited: t("door.tooMany"), feature_off: t("door.closed"), generic: t("door.error.generic") },
  };
}

export function ticketLabels(t: TFunction): TicketLabels {
  return {
    number: t("ticket.number"),
    aheadOne: t("ticket.ahead_one"),
    aheadOther: t("ticket.ahead_other"),
    next: t("ticket.next"),
    called: t("ticket.called"),
    served: t("ticket.served"),
    noShow: t("ticket.noShow"),
    skipped: t("ticket.skipped"),
    notSeen: t("ticket.notSeen"),
    cancelled: t("ticket.cancelled"),
    closed: t("ticket.closed"),
    keepOpen: t("ticket.keepOpen"),
    offline: t("ticket.offline"),
  };
}

function displayWords(t: TFunction): DisplayWords {
  return {
    nowServing: t("display.nowServing"),
    next: t("display.next"),
    none: t("display.none"),
    noneWaiting: t("display.noneWaiting"),
    closed: t("display.closed"),
    stopped: t("display.stopped"),
    offline: t("display.offline"),
    start: t("display.start"),
    startHint: t("display.startHint"),
    called: t("display.called"),
    noFees: t("display.noFees"),
  };
}

/** The display's words in English, Hindi and Telugu (shown together, whatever the TV's browser language). */
export function displayLabels(): DisplayLabels {
  return { en: displayWords(queueTranslator("en")), hi: displayWords(queueTranslator("hi")), te: displayWords(queueTranslator("te")) };
}

/** The poster's lines in the three languages (the poster frame is English, the instruction is repeated). */
export function posterLines(): { locale: Locale; title: string; scan: string; intro: string }[] {
  return LOCALES.map((locale) => {
    const t = queueTranslator(locale);
    return { locale, title: t("poster.title"), scan: t("poster.scan"), intro: t("poster.intro") };
  });
}
