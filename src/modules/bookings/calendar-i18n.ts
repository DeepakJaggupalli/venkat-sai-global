import "server-only";

import { CONTACT } from "@/config/contact";
import { DEFAULT_LOCALE, isLocale, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import type { TFunction } from "@/i18n/server";

import { formatClock, formatSlotDate, VENUE_TIME_ZONE, venueDateTimeToUtc } from "./rules";
import type { PublicSlotView } from "./schemas";

/**
 * Words of the translated "Add to calendar" file (catalogue `worker-calendar`, en/hi/te, server-only; Hindi and
 * Telugu wording awaits native-speaker review). The language comes from `?lang=` on /book/<slot code>/calendar and is
 * used only while site.booking_calendar is on; anything else is English. Odia and Arabic visitors get English.
 */

export function calendarT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["worker-calendar"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-calendar"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

/** `?lang=` when it is en/hi/te and the switch is on, otherwise English (pure). */
export function calendarLocale(lang: string | null | undefined, switchOn: boolean): Locale {
  return switchOn && isLocale(lang) ? lang : DEFAULT_LOCALE;
}

/** "Friday, 5 December 2026" in English (as on the pages); Hindi and Telugu use the server's Intl wording. */
function slotDateIn(isoDate: string, locale: Locale): string {
  if (locale === DEFAULT_LOCALE) return formatSlotDate(isoDate);
  try {
    return new Intl.DateTimeFormat(`${locale}-IN`, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${isoDate}T00:00:00.000Z`));
  } catch {
    return formatSlotDate(isoDate);
  }
}

/** The venue clock time ("9:30 am" in English). */
function clockIn(isoDate: string, hhmm: string, locale: Locale): string {
  if (locale === DEFAULT_LOCALE) return formatClock(hhmm);
  try {
    return new Intl.DateTimeFormat(`${locale}-IN`, { hour: "numeric", minute: "2-digit", timeZone: VENUE_TIME_ZONE }).format(venueDateTimeToUtc(isoDate, hhmm));
  } catch {
    return formatClock(hhmm);
  }
}

export type CalendarEventWords = { title: string; description: string };

/**
 * Title and description of a slot's calendar event: kind and title, trade, booking code (when given), the venue clock
 * time with "India time (IST)" (DTSTART / DTEND stay in UTC, so every calendar app shows the right local time), place,
 * what to bring, the fee note exactly as staff typed it, "never pay for a job", the office number and a link (the
 * interview guide, or the slot's booking page).
 */
export function calendarEventWords(input: {
  slot: Pick<PublicSlotView, "kind" | "title" | "trade" | "date" | "startTime" | "endTime" | "venue" | "instructions" | "feeNote">;
  bookingCode: string | null;
  locale: Locale;
  /** Absolute /prepare link (guide switched on, not a training date), else null. */
  prepareUrl: string | null;
  /** Absolute link to the slot's booking page. */
  detailsUrl: string;
}): CalendarEventWords {
  const { slot, locale } = input;
  const t = calendarT(locale);
  const start = clockIn(slot.date, slot.startTime, locale);
  const time = slot.endTime ? t("event.timeRange", { start, end: clockIn(slot.date, slot.endTime, locale) }) : start;
  const description = [
    t("event.trade", { trade: slot.trade }),
    input.bookingCode ? t("event.code", { code: input.bookingCode }) : null,
    t("event.when", { date: slotDateIn(slot.date, locale), time }),
    t("event.venue", { venue: slot.venue }),
    slot.instructions ? t("event.bring", { text: slot.instructions }) : null,
    slot.feeNote ? t("event.fees", { text: slot.feeNote }) : null,
    t("event.neverPay"),
    t("event.contact", { phone: CONTACT.whatsapp.display }),
    input.prepareUrl ? t("event.prepare", { url: input.prepareUrl }) : t("event.details", { url: input.detailsUrl }),
    CONTACT.businessName,
  ]
    .filter(Boolean)
    .join("\n");
  return { title: t("event.title", { kind: t(`kind.${slot.kind}`), title: slot.title }), description };
}

/** The "Add to calendar" link words in a language (entry pass page). */
export function calendarLinkLabels(locale: Locale): { add: string; hint: string } {
  const t = calendarT(locale);
  return { add: t("link.add"), hint: t("link.hint") };
}
