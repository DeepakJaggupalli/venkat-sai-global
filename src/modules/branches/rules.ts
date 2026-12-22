/**
 * Pure rules of Branches (client-safe): the summary period and how an office number is shown.
 */
import { parsePhoneNumberFromString } from "libphonenumber-js/min";

import { isCalendarDay } from "@/lib/validation";

/** Longest period the branch summary counts (one year and a day, so a full leap year fits). */
export const SUMMARY_MAX_DAYS = 366;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

function isDay(value: string | undefined): value is string {
  return Boolean(value && ISO_DAY.test(value) && isCalendarDay(value));
}

function shiftDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export type SummaryRange = { from: string; to: string; days: number; chosen: boolean };

/**
 * The period of the branch summary: the ?from=&to= chosen on the page (inclusive India calendar days), else the last
 * `defaultDays` days up to today. Only a start = from then to today (or that day); only an end = `defaultDays` days up
 * to it. A reversed period is swapped and a longer one is cut to SUMMARY_MAX_DAYS from its end.
 */
export function resolveSummaryRange(raw: { from?: string; to?: string }, defaultDays: number, today: string): SummaryRange {
  const days = Math.min(Math.max(1, Math.trunc(defaultDays)), SUMMARY_MAX_DAYS);
  const chosenFrom = isDay(raw.from) ? raw.from : undefined;
  const chosenTo = isDay(raw.to) ? raw.to : undefined;
  if (!chosenFrom && !chosenTo) return { from: shiftDays(today, -(days - 1)), to: today, days, chosen: false };
  const rawFrom = chosenFrom ?? shiftDays(chosenTo ?? today, -(days - 1));
  const rawTo = chosenTo ?? (rawFrom > today ? rawFrom : today);
  const [start, to] = rawFrom <= rawTo ? [rawFrom, rawTo] : [rawTo, rawFrom];
  const span = Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${start}T00:00:00.000Z`)) / DAY_MS) + 1;
  const from = span > SUMMARY_MAX_DAYS ? shiftDays(to, -(SUMMARY_MAX_DAYS - 1)) : start;
  return { from, to, days: Math.min(span, SUMMARY_MAX_DAYS), chosen: true };
}

/** "+919494263388" → "+91 94942 63388" (the stored number when it cannot be parsed). */
export function formatOfficePhone(e164: string): string {
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}
