/**
 * Structured batch timetable (client-safe, pure; unit-tested in timetable.test.ts): which calendar dates are class
 * days, and labels for class days and times. Weekday and time labels come from Intl (ICU), so Hindi and Telugu
 * names are never hand-written. `classDays` null means "no fixed timetable": every day inside the batch dates may be
 * a class day (staff can take attendance on any of them).
 */
import { addDays } from "./rules";

/** ISO weekdays: 1 = Monday ... 7 = Sunday. */
export const ISO_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type IsoWeekday = (typeof ISO_WEEKDAYS)[number];

/** "HH:MM", 24-hour clock, zero-padded (the same rule as the database check and booking slots). */
export const CLASS_TIME_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

/** The most dates one attendance sheet or planned-dates list covers. */
export const MAX_TIMETABLE_DAYS = 62;

export type TimetableBatch = { startsOn: string | null; endsOn: string | null; classDays: readonly number[] | null };

/** ISO weekday of a calendar date (YYYY-MM-DD). */
export function isoWeekday(isoDate: string): IsoWeekday {
  const day = new Date(`${isoDate}T00:00:00.000Z`).getUTCDay();
  return (day === 0 ? 7 : day) as IsoWeekday;
}

/** Class days sorted and de-duplicated; anything outside 1..7 is ignored (null and [] both mean none). */
export function classDaysOf(batch: Pick<TimetableBatch, "classDays">): IsoWeekday[] {
  return [...new Set((batch.classDays ?? []).filter((d): d is IsoWeekday => Number.isInteger(d) && d >= 1 && d <= 7))].sort((a, b) => a - b);
}

/** The date lies inside the batch dates (open ends allowed). */
export function inBatchDates(batch: Pick<TimetableBatch, "startsOn" | "endsOn">, isoDate: string): boolean {
  return (!batch.startsOn || isoDate >= batch.startsOn) && (!batch.endsOn || isoDate <= batch.endsOn);
}

/** Inside the batch dates and on one of its class days (any day when the batch has no fixed timetable). */
export function isClassDay(batch: TimetableBatch, isoDate: string): boolean {
  if (!inBatchDates(batch, isoDate)) return false;
  const days = classDaysOf(batch);
  return days.length === 0 || days.includes(isoWeekday(isoDate));
}

/**
 * Class dates between `from` and `to` (inclusive), clipped to the batch dates, at most `max` (62 by default). With
 * no fixed timetable every day in range counts.
 */
export function plannedClassDates(batch: TimetableBatch, range: { from: string; to: string; max?: number }): string[] {
  const max = Math.min(range.max ?? MAX_TIMETABLE_DAYS, MAX_TIMETABLE_DAYS);
  const from = batch.startsOn && batch.startsOn > range.from ? batch.startsOn : range.from;
  const to = batch.endsOn && batch.endsOn < range.to ? batch.endsOn : range.to;
  const out: string[] = [];
  // Walk at most a year of days so a bad range can never loop for long.
  for (let d = from, steps = 0; d <= to && out.length < max && steps < 366; d = addDays(d, 1), steps++) {
    if (isClassDay(batch, d)) out.push(d);
  }
  return out;
}

/**
 * The whole batch as consecutive periods of at most 62 days (from its start, or its first saved day, to its end or
 * today), so the attendance page can offer one sheet per period instead of silently cutting a long batch short.
 */
export function sheetPeriods(batch: Pick<TimetableBatch, "startsOn" | "endsOn">, firstSessionDate: string | null, today: string): { from: string; to: string }[] {
  const from = batch.startsOn ?? firstSessionDate ?? today;
  const end = batch.endsOn && batch.endsOn > from ? batch.endsOn : !batch.endsOn && today > from ? today : from;
  const out: { from: string; to: string }[] = [];
  for (let start = from; start <= end; start = addDays(start, MAX_TIMETABLE_DAYS)) {
    const last = addDays(start, MAX_TIMETABLE_DAYS - 1);
    out.push({ from: start, to: last < end ? last : end });
  }
  return out;
}

/** Monday of the ISO week a date falls in. */
export function weekStart(isoDate: string): string {
  return addDays(isoDate, 1 - isoWeekday(isoDate));
}

/** Whole days from `a` to `b` (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** A weekday name in a locale ("Mon", "सोम", "సోమ"). 2024-01-01 was a Monday. */
export function weekdayName(day: IsoWeekday, intlLocale: string, width: "short" | "long" = "short"): string {
  return new Intl.DateTimeFormat(intlLocale, { weekday: width, timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, day)));
}

/** "Mon, Tue, Wed, Thu, Fri and Sat" in the locale; "" when there are no class days. */
export function classDaysLabel(days: readonly number[] | null, intlLocale: string, width: "short" | "long" = "short"): string {
  const list = classDaysOf({ classDays: days }).map((d) => weekdayName(d, intlLocale, width));
  if (!list.length) return "";
  return new Intl.ListFormat(intlLocale, { style: "long", type: "conjunction" }).format(list);
}

/** "09:00" → "9:00 am" (en-IN) or the locale's form; the value is a wall-clock time, so no time zone shift. */
export function formatClassTime(hhmm: string, intlLocale: string): string {
  if (!CLASS_TIME_RE.test(hhmm)) return hhmm;
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return new Intl.DateTimeFormat(intlLocale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1, h, m)));
}

/** Start and end labels for a class time; null when there is no start time. */
export function classTimeParts(start: string | null, end: string | null, intlLocale: string): { start: string; end: string | null } | null {
  if (!start) return null;
  return { start: formatClassTime(start, intlLocale), end: end ? formatClassTime(end, intlLocale) : null };
}

/** English admin label: "09:00 to 13:00", "From 09:00", or "". */
export function classTimeText(start: string | null, end: string | null): string {
  if (!start) return "";
  return end ? `${start} to ${end}` : `From ${start}`;
}
