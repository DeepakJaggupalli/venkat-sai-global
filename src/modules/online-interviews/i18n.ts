import "server-only";

import { DEFAULT_LOCALE, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import type { TFunction } from "@/i18n/server";
import { formatClock, formatSlotDate, VENUE_TIME_ZONE, venueDateTimeToUtc } from "@/modules/bookings/rules";

/**
 * Worker words of online interviews (catalogue `worker-interview`, en/hi/te, server-side; Hindi and Telugu wording
 * awaits native-speaker review): the entry pass note and the WhatsApp reminder staff send. Dates and clock times are
 * written in the language (English as on the pages).
 */

export function interviewT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["worker-interview"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-interview"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

/** "Friday, 5 December 2026" in the language. */
export function dateIn(isoDate: string, locale: Locale): string {
  if (locale === DEFAULT_LOCALE) return formatSlotDate(isoDate);
  try {
    return new Intl.DateTimeFormat(`${locale}-IN`, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${isoDate}T00:00:00.000Z`));
  } catch {
    return formatSlotDate(isoDate);
  }
}

/** The venue clock time ("9:30 am" in English). */
export function clockIn(isoDate: string, hhmm: string, locale: Locale): string {
  if (locale === DEFAULT_LOCALE) return formatClock(hhmm);
  try {
    return new Intl.DateTimeFormat(`${locale}-IN`, { hour: "numeric", minute: "2-digit", timeZone: VENUE_TIME_ZONE }).format(venueDateTimeToUtc(isoDate, hhmm));
  } catch {
    return formatClock(hhmm);
  }
}

/**
 * The WhatsApp reminder for one person: their time in India, and either the office address or (joining on their own
 * phone) the link and the meeting note. Never the employer's email or other people's times.
 */
export function whatsappReminder(input: {
  locale: Locale;
  firstName: string;
  code: string;
  title: string;
  date: string;
  time: string;
  venue: string;
  ownPhone: boolean;
  meetingUrl: string;
  meetingNote: string | null;
}): string {
  const t = interviewT(input.locale);
  const lines = [
    t("wa.hello", { name: input.firstName }),
    t("wa.when", { title: input.title, date: dateIn(input.date, input.locale), time: clockIn(input.date, input.time, input.locale) }),
    input.ownPhone ? t("wa.ownPhone", { link: input.meetingUrl }) : t("wa.office", { venue: input.venue }),
    input.ownPhone && input.meetingNote ? t("wa.note", { note: input.meetingNote }) : null,
    input.ownPhone ? t("wa.tips") : null,
    t("wa.code", { code: input.code }),
    t("wa.neverPay"),
  ];
  return lines.filter(Boolean).join("\n\n");
}
