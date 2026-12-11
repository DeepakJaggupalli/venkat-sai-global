/**
 * Report periods (pure, client-safe; unit-tested in periods.test.ts). Weeks run Monday to Sunday and months by the
 * calendar, both in India time (IST is UTC+05:30 all year, so a fixed offset is exact). The default is the last
 * completed week (or month). The current period may be chosen too: it is "so far" (partial) and is compared with the
 * same elapsed time of the period before, never with a whole one.
 */
import { z } from "zod";

import { venueNow, VENUE_UTC_OFFSET_MINUTES } from "@/modules/bookings/rules";
import { addDays } from "@/modules/training/rules";
import { daysBetween, weekStart } from "@/modules/training/timetable";

import type { ReportKind, ReportRange } from "./types";

export const REPORT_KINDS = ["week", "month"] as const satisfies readonly ReportKind[];

/** How far back a report may go (older start dates fall back to the default period). */
export const REPORT_HISTORY_MONTHS = 24;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Search params of the page and the PDF route. Anything unexpected falls back to the default (last full week). */
export const reportParamsSchema = z.object({
  period: z.enum(REPORT_KINDS).catch("week"),
  start: z.string().regex(ISO_DAY).optional().catch(undefined),
});
export type ReportParams = z.infer<typeof reportParamsSchema>;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** A real calendar day (2026-02-31 is not). */
export function isCalendarDay(value: string): boolean {
  if (!ISO_DAY.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** The instant an India-time calendar day starts (00:00 IST). */
export function istMidnight(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) - VENUE_UTC_OFFSET_MINUTES * 60_000);
}

/** First day of the month of `day` ("2026-12-11" -> "2026-12-01"). */
export function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

/** First day of the month `n` months after the month of `day` (n may be negative). */
export function addMonths(day: string, n: number): string {
  const [y, m] = day.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}

/** The period start that contains `day`. */
function snap(kind: ReportKind, day: string): string {
  return kind === "week" ? weekStart(day) : monthStart(day);
}

function shift(kind: ReportKind, start: string, n: number): string {
  return kind === "week" ? addDays(start, 7 * n) : addMonths(start, n);
}

function parts(day: string): { y: number; m: number; d: number } {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return { y, m, d };
}

/** "30 Nov to 6 Dec 2026", "7 to 13 Dec 2026", "29 Dec 2025 to 4 Jan 2026" (Monday to Sunday). */
export function weekLabel(start: string): string {
  const a = parts(start);
  const b = parts(addDays(start, 6));
  const end = `${b.d} ${SHORT_MONTHS[b.m - 1]} ${b.y}`;
  if (a.y !== b.y) return `${a.d} ${SHORT_MONTHS[a.m - 1]} ${a.y} to ${end}`;
  if (a.m !== b.m) return `${a.d} ${SHORT_MONTHS[a.m - 1]} to ${end}`;
  return `${a.d} to ${end}`;
}

/** "November 2026". */
export function monthLabel(start: string): string {
  const { y, m } = parts(start);
  return `${MONTHS[m - 1]} ${y}`;
}

/** "11 December 2026" (a calendar day, for "Printed on"). */
export function longDay(day: string): string {
  const { y, m, d } = parts(day);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

function periodLabel(kind: ReportKind, start: string): string {
  return kind === "week" ? weekLabel(start) : monthLabel(start);
}

/** The period start the page shows without a start date: the last completed week or month. */
export function defaultStart(kind: ReportKind, now: Date = new Date()): string {
  return shift(kind, snap(kind, venueNow(now).date), -1);
}

/**
 * The period to report on. `start` is snapped to its Monday or the 1st of its month; a future start shows the current
 * period (so far); a start older than 24 months, or an impossible date, shows the default (the last completed period).
 */
export function reportRange(kind: ReportKind, start: string | undefined, now: Date = new Date()): ReportRange {
  const today = venueNow(now).date;
  const current = snap(kind, today);
  const floor = addMonths(monthStart(today), -REPORT_HISTORY_MONTHS);
  const fallback = shift(kind, current, -1);
  let startDay = start && isCalendarDay(start) ? snap(kind, start) : fallback;
  if (startDay > current) startDay = current;
  if (startDay < floor) startDay = fallback;

  const partial = startDay === current;
  const endDay = shift(kind, startDay, 1);
  const prevStartDay = shift(kind, startDay, -1);
  const from = istMidnight(startDay);
  const prevFrom = istMidnight(prevStartDay);

  let to = istMidnight(endDay);
  let toDay = endDay;
  let prevTo = from;
  let prevToDay = startDay;
  let prevLabel = kind === "week" ? "the week before" : monthLabel(prevStartDay);
  if (partial) {
    // Same elapsed time of the period before; a longer month before is cut, a shorter one is used whole.
    to = now;
    toDay = addDays(today, 1);
    const elapsedDays = daysBetween(startDay, today) + 1;
    prevTo = new Date(Math.min(prevFrom.getTime() + (now.getTime() - from.getTime()), from.getTime()));
    const cut = addDays(prevStartDay, elapsedDays);
    prevToDay = cut < startDay ? cut : startDay;
    prevLabel = kind === "week" ? "the same days of the week before" : `the first ${daysBetween(prevStartDay, prevToDay)} days of ${monthLabel(prevStartDay)}`;
  }

  const prevStart = shift(kind, startDay, -1);
  const nextStart = shift(kind, startDay, 1);
  return {
    kind,
    startDay,
    endDay,
    prevStartDay,
    toDay,
    prevToDay,
    from,
    to,
    prevFrom,
    prevTo,
    label: periodLabel(kind, startDay),
    prevLabel,
    columns: kind === "week" ? { current: "This week", previous: "Week before" } : { current: "This month", previous: "Month before" },
    partial,
    prevStart: prevStart >= floor ? prevStart : null,
    nextStart: nextStart <= current ? nextStart : null,
    isDefault: startDay === fallback,
  };
}

/** The last completed Monday-to-Sunday week (the Monday email). */
export function lastCompletedWeek(now: Date = new Date()): ReportRange {
  return reportRange("week", undefined, now);
}

/** True on Mondays in India time. */
export function isIndiaMonday(now: Date = new Date()): boolean {
  return new Date(`${venueNow(now).date}T00:00:00.000Z`).getUTCDay() === 1;
}

/** The next Monday in India time after today (the next email day). */
export function nextIndiaMonday(now: Date = new Date()): string {
  return addDays(weekStart(venueNow(now).date), 7);
}

/** Page or PDF link of a period (no start = the default period). */
export function reportHref(base: string, kind: ReportKind, start?: string | null): string {
  return start ? `${base}?period=${kind}&start=${start}` : `${base}?period=${kind}`;
}

/** venkat-sai-report-week-2026-11-30.pdf / venkat-sai-report-month-2026-11.pdf */
export function reportFilename(range: Pick<ReportRange, "kind" | "startDay">): string {
  return `venkat-sai-report-${range.kind}-${range.kind === "week" ? range.startDay : range.startDay.slice(0, 7)}.pdf`;
}
