import type { OfficeWeeklyHoursSetting } from "@/config/settings";
import type { StaffLeaveKind, StaffLeavePart, StaffLeaveStatus } from "@/db/schema/staff-attendance";
import { STAFF_LEAVE_KINDS } from "@/db/schema/staff-attendance";
import { addDays, formatOfficeTime, hoursOn, weekdayOf, weeklyHoursSet, type OfficeDayException } from "@/modules/office-hours/rules";
import { dayDifference, minutesOf, timeOf, zonedDay, zonedParts, zonedTimeToInstant } from "@/modules/time-converter/zones";

import { STAFF_LEAVE_PART_SHORT, type TeamDayState } from "./labels";

/**
 * Pure rules of staff attendance and leave (client-safe). Days are "YYYY-MM-DD" in the office time zone. Working days
 * come from the office hours (weekly hours plus the dated closed days and special hours); with no weekly hours set,
 * Monday to Saturday count as working days and no check in is ever marked late.
 */

export type OfficeWeek = {
  weekly: OfficeWeeklyHoursSetting;
  /** At least one weekday has valid hours. */
  set: boolean;
  /** Closed days and special hours by date. */
  exceptions: ReadonlyMap<string, OfficeDayException>;
};

export function officeWeek(weekly: OfficeWeeklyHoursSetting, exceptions: readonly OfficeDayException[]): OfficeWeek {
  return { weekly, set: weeklyHoursSet(weekly), exceptions: new Map(exceptions.map((e) => [e.day, e])) };
}

/** Longest range walked day by day (a request is capped by leave.max_days long before this). */
const MAX_RANGE_DAYS = 400;

/** The office day of an instant. */
export function officeDayOf(at: Date | number, zone: string): string {
  return zonedDay(at, zone);
}

/** Is the office open that day? Without weekly hours: Monday to Saturday, unless the date is marked closed. */
export function isWorkingDay(day: string, week: OfficeWeek): boolean {
  if (week.set) return hoursOn(day, week.weekly, week.exceptions) !== null;
  const exception = week.exceptions.get(day);
  if (exception) return exception.kind !== "closed" && Boolean(exception.opensAt && exception.closesAt);
  return weekdayOf(day) !== "sun";
}

/** Every date from `from` to `to` (inclusive); empty when `to` is before `from`. */
export function datesBetween(from: string, to: string): string[] {
  const count = Math.min(dayDifference(from, to) + 1, MAX_RANGE_DAYS);
  return Array.from({ length: Math.max(count, 0) }, (_, i) => addDays(from, i));
}

/** Working days in the range. */
export function workingDaysBetween(from: string, to: string, week: OfficeWeek): string[] {
  return datesBetween(from, to).filter((day) => isWorkingDay(day, week));
}

/** Leave days a request counts: working days, or 0.5 for half of one working day. */
export function leaveDaysFor(input: { fromDate: string; toDate: string; part: StaffLeavePart }, week: OfficeWeek): number {
  if (input.part !== "full") return input.fromDate === input.toDate && isWorkingDay(input.fromDate, week) ? 0.5 : 0;
  return workingDaysBetween(input.fromDate, input.toDate, week).length;
}

/**
 * Minutes a check in came after the opening time plus the grace minutes; null when not late, when lateMinutes is 0,
 * when no weekly hours are set or when the office is closed that day.
 */
export function minutesLate(checkInAt: Date, day: string, zone: string, week: OfficeWeek, lateMinutes: number): number | null {
  if (!lateMinutes || !week.set) return null;
  const hours = hoursOn(day, week.weekly, week.exceptions);
  const opening = hours ? minutesOf(hours.open) : null;
  if (opening === null) return null;
  const late = Math.floor((checkInAt.getTime() - zonedTimeToInstant(day, opening, zone)) / 60_000);
  return late > lateMinutes ? late : null;
}

/** Minutes between check in and check out; null until both are there. */
export function workedMinutes(checkInAt: Date | null, checkOutAt: Date | null): number | null {
  if (!checkInAt || !checkOutAt) return null;
  return Math.max(0, Math.floor((checkOutAt.getTime() - checkInAt.getTime()) / 60_000));
}

/** 455 -> "7 h 35 min"; 60 -> "1 h"; 20 -> "20 min". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Hours as a number with two decimals (Excel). */
export function hoursNumber(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

/** "9:32 am" in the office zone. */
export function clockTime(at: Date, zone: string): string {
  const p = zonedParts(at, zone);
  return formatOfficeTime(timeOf(p.hour * 60 + p.minute));
}

/** "HH:MM" (24-hour) in the office zone, for the correction form. */
export function clockInput(at: Date | null, zone: string): string {
  if (!at) return "";
  const p = zonedParts(at, zone);
  return timeOf(p.hour * 60 + p.minute);
}

/** The instant of "HH:MM" on an office day. */
export function instantOn(day: string, time: string, zone: string): Date | null {
  const minute = minutesOf(time);
  return minute === null ? null : new Date(zonedTimeToInstant(day, minute, zone));
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
const SHORT_WEEKDAYS = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" } as const;

/** "2026-12-25" -> "25 December 2026". */
export function dayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return `${d} ${MONTHS[m - 1] ?? ""} ${y}`;
}

/** "2026-12-25" -> "Fri 25". */
export function shortDayLabel(day: string): string {
  return `${SHORT_WEEKDAYS[weekdayOf(day)]} ${Number(day.slice(8, 10))}`;
}

/** "25 December 2026", "25 to 27 December 2026", "30 December 2026 to 2 January 2027", with "(first half)" for a half day. */
export function leaveDatesText(input: { fromDate: string; toDate: string; part: StaffLeavePart }): string {
  const half = STAFF_LEAVE_PART_SHORT[input.part];
  if (input.fromDate === input.toDate) return half ? `${dayLabel(input.fromDate)} (${half})` : dayLabel(input.fromDate);
  if (input.fromDate.slice(0, 7) === input.toDate.slice(0, 7)) return `${Number(input.fromDate.slice(8, 10))} to ${dayLabel(input.toDate)}`;
  return `${dayLabel(input.fromDate)} to ${dayLabel(input.toDate)}`;
}

/** "1 day", "0.5 day", "3 days". */
export function daysText(days: number): string {
  return `${days} ${days === 1 || days === 0.5 ? "day" : "days"}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Months
// ---------------------------------------------------------------------------------------------------------------------

export function monthOf(day: string): string {
  return day.slice(0, 7);
}

export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

/** "2026-12" -> "December 2026". */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return `${MONTHS[m - 1] ?? ""} ${y}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Leave
// ---------------------------------------------------------------------------------------------------------------------

/** The requester may cancel a pending request, or an approved one that has not started. */
export function canCancelLeave(row: { status: StaffLeaveStatus; fromDate: string }, today: string): boolean {
  return row.status === "pending" || (row.status === "approved" && row.fromDate > today);
}

/** The first day a non-sick request may start (leave.notice_days; 0 = any day, past days included). */
export function earliestStart(today: string, noticeDays: number): string | null {
  return noticeDays > 0 ? addDays(today, noticeDays) : null;
}

/** For the leave form: the notice rule in words (null = any day). */
export function noticeHint(today: string, noticeDays: number): string | null {
  const earliest = earliestStart(today, noticeDays);
  return earliest ? `Ask at least ${noticeDays} ${noticeDays === 1 ? "day" : "days"} ahead (first day ${dayLabel(earliest)} or later). Sick leave can be asked for any day.` : null;
}

export type YearTotals ={ byKind: Record<StaffLeaveKind, { approved: number; pending: number }>; approved: number; pending: number };

/** Days per kind in a calendar year (by the first day of each request); declined and cancelled requests do not count. */
export function yearTotals(rows: readonly { kind: StaffLeaveKind; status: StaffLeaveStatus; fromDate: string; days: number }[], year: number): YearTotals {
  const byKind = Object.fromEntries(STAFF_LEAVE_KINDS.map((k) => [k, { approved: 0, pending: 0 }])) as YearTotals["byKind"];
  let approved = 0;
  let pending = 0;
  for (const row of rows) {
    if (Number(row.fromDate.slice(0, 4)) !== year) continue;
    if (row.status === "approved") {
      byKind[row.kind].approved += row.days;
      approved += row.days;
    } else if (row.status === "pending") {
      byKind[row.kind].pending += row.days;
      pending += row.days;
    }
  }
  return { byKind, approved, pending };
}

/** A team member's state today: the buttons first (someone on a half day who came in shows In), then approved leave. */
export function teamDayState(input: { checkInAt: Date | null; checkOutAt: Date | null; onLeave: boolean }): TeamDayState {
  if (input.checkInAt && !input.checkOutAt) return "in";
  if (input.checkInAt && input.checkOutAt) return "out";
  return input.onLeave ? "on_leave" : "not_in";
}
