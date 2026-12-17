import type { OfficeWeeklyHoursSetting } from "@/config/settings";
import type { OfficeHolidayKind } from "@/db/schema/office-hours";
import { minutesOf, zonedDay, zonedParts } from "@/modules/time-converter/zones";

/**
 * Open now / closed now (client-safe, pure). The weekly hours (`office.weekly_hours`) and the dated exceptions
 * (`office_holidays`: closed all day, or special hours) are read in the office time zone. A day's hours count only when
 * both times are "HH:MM" and opening is before closing; anything else counts as closed that day.
 */

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

/** A holiday or special-hours day as the rules need it (also what the contact page lists). */
export type OfficeDayException = { day: string; name: string; kind: OfficeHolidayKind; opensAt: string | null; closesAt: string | null; note: string | null };

export type DayHours = { open: string; close: string };

export type OfficeStatus =
  | { state: "not_set" }
  | { state: "open" | "closing_soon"; closesAt: string; holiday: OfficeDayException | null }
  | { state: "closed"; opensAt: { day: string; weekday: Weekday; time: string; inDays: number } | null; holiday: OfficeDayException | null };

/** How many days ahead the next opening is looked for. */
const NEXT_OPENING_DAYS = 60;

function validHours(value: { open: string; close: string } | null | undefined): DayHours | null {
  if (!value) return null;
  const open = minutesOf(value.open);
  const close = minutesOf(value.close);
  return open !== null && close !== null && open < close ? { open: value.open, close: value.close } : null;
}

/** At least one weekday has valid hours (otherwise the contact page keeps the business hours text). */
export function weeklyHoursSet(weekly: OfficeWeeklyHoursSetting | null | undefined): boolean {
  return WEEKDAYS.some((d) => validHours(weekly?.[d]) !== null);
}

/** Weekday of a "YYYY-MM-DD" date. */
export function weekdayOf(day: string): Weekday {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const sundayFirst = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return WEEKDAYS[(sundayFirst + 6) % 7]!;
}

/** "YYYY-MM-DD" plus n days. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** The office's hours on a date: the exception for that date first, else the weekly hours. Null = closed. */
export function hoursOn(day: string, weekly: OfficeWeeklyHoursSetting, exceptions: ReadonlyMap<string, OfficeDayException>): DayHours | null {
  const exception = exceptions.get(day);
  if (exception) return exception.kind === "closed" || !exception.opensAt || !exception.closesAt ? null : validHours({ open: exception.opensAt, close: exception.closesAt });
  return validHours(weekly[weekdayOf(day)]);
}

export function officeStatus(input: {
  now: Date | number;
  zone: string;
  weekly: OfficeWeeklyHoursSetting;
  holidays: readonly OfficeDayException[];
  closingSoonMinutes: number;
}): OfficeStatus {
  if (!weeklyHoursSet(input.weekly)) return { state: "not_set" };
  const exceptions = new Map(input.holidays.map((h) => [h.day, h]));
  const today = zonedDay(input.now, input.zone);
  const parts = zonedParts(input.now, input.zone);
  const minute = parts.hour * 60 + parts.minute;
  const holiday = exceptions.get(today) ?? null;
  const hours = hoursOn(today, input.weekly, exceptions);

  if (hours) {
    const open = minutesOf(hours.open)!;
    const close = minutesOf(hours.close)!;
    if (minute >= open && minute < close) {
      const soon = input.closingSoonMinutes > 0 && close - minute <= input.closingSoonMinutes;
      return { state: soon ? "closing_soon" : "open", closesAt: hours.close, holiday };
    }
    if (minute < open) return { state: "closed", opensAt: { day: today, weekday: weekdayOf(today), time: hours.open, inDays: 0 }, holiday };
  }

  for (let n = 1; n <= NEXT_OPENING_DAYS; n++) {
    const day = addDays(today, n);
    const next = hoursOn(day, input.weekly, exceptions);
    if (next) return { state: "closed", opensAt: { day, weekday: weekdayOf(day), time: next.open, inDays: n }, holiday };
  }
  return { state: "closed", opensAt: null, holiday };
}

/** "09:30" -> "9:30 am" (English pages: the contact page and admin). */
export function formatOfficeTime(time: string): string {
  const m = minutesOf(time);
  if (m === null) return time;
  const hour = Math.floor(m / 60);
  const minute = m % 60;
  const suffix = hour < 12 ? "am" : "pm";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, "0")} ${suffix}`;
}

/** One line for the badge, e.g. "Open now, closes at 6:00 pm" or "Closed now, opens Monday at 9:30 am". */
export function officeStatusText(status: OfficeStatus): string {
  switch (status.state) {
    case "not_set":
      return "";
    case "open":
      return `Open now, closes at ${formatOfficeTime(status.closesAt)}`;
    case "closing_soon":
      return `Closes soon, at ${formatOfficeTime(status.closesAt)}`;
    case "closed": {
      const reason = status.holiday?.kind === "closed" ? ` today for ${status.holiday.name}` : "";
      if (!status.opensAt) return `Closed now${reason}`;
      const { inDays, weekday, time, day } = status.opensAt;
      const when = inDays === 0 ? "today" : inDays === 1 ? "tomorrow" : inDays < 7 ? WEEKDAY_LABELS[weekday] : `${WEEKDAY_LABELS[weekday]} ${formatDayMonth(day)}`;
      return `Closed now${reason}, opens ${when} at ${formatOfficeTime(time)}`;
    }
  }
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-12-25" -> "25 December". */
export function formatDayMonth(day: string): string {
  const [, m, d] = day.split("-").map(Number) as [number, number, number];
  return `${d} ${MONTHS[m - 1] ?? ""}`.trim();
}
