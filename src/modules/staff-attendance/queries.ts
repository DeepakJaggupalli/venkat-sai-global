import "server-only";

import { aliasedTable, and, asc, count, desc, eq, gte, inArray, lte, ne, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { branches, staffAttendance, staffLeaveRequests, users } from "@/db/schema";
import type { StaffAttendanceSource, StaffLeaveKind, StaffLeavePart, StaffLeaveStatus } from "@/db/schema/staff-attendance";
import { ActionError } from "@/lib/actions";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { listHolidays, officeZone } from "@/modules/office-hours/queries";
import type { OfficeDayException } from "@/modules/office-hours/rules";
import { getSetting, getSettings } from "@/modules/settings";

import { TEAM_PERMISSION, type TeamDayState } from "./labels";
import { datesBetween, isWorkingDay, minutesLate, monthRange, officeDayOf, officeWeek, teamDayState, workedMinutes, yearTotals, type OfficeWeek, type YearTotals } from "./rules";

/**
 * Reads of staff attendance and leave. A staff member reads their own rows (session id, never a form id); the team
 * view, the leave decisions and the month sheet need tasks.team. The calendar loader reads approved leave with the
 * name and dates only. Reasons and kinds are returned only to the person and to managers.
 */

const MY_LEAVE_LIMIT = 100;
const MONTH_LEAVE_LIMIT = 300;

function assertTeam(ctx: StaffContext): void {
  if (!staffCan(ctx, TEAM_PERMISSION)) throw new ActionError("Only managers with the team view can see this.", { code: "forbidden" });
}

/** The office week: weekly hours plus the closed days and special hours (upcoming and the recent past). */
export async function loadOfficeWeek(): Promise<OfficeWeek> {
  const [weekly, upcoming, past] = await Promise.all([getSetting("office.weekly_hours"), listHolidays("upcoming"), listHolidays("past")]);
  const exceptions: OfficeDayException[] = [...past, ...upcoming].map((r) => ({ day: r.day, name: r.name, kind: r.kind, opensAt: r.opensAt, closesAt: r.closesAt, note: r.note }));
  return officeWeek(weekly ?? {}, exceptions);
}

/** Office zone, today there, the office week and the late rule: what every attendance view needs. */
export async function attendanceContext(now: Date = new Date()) {
  const zone = officeZone();
  const [week, lateMinutes] = await Promise.all([loadOfficeWeek(), getSetting("attendance.late_minutes")]);
  return { zone, today: officeDayOf(now, zone), week, lateMinutes };
}

// ---------------------------------------------------------------------------------------------------------------------
// Attendance
// ---------------------------------------------------------------------------------------------------------------------

export type AttendanceRecord = {
  id: string;
  userId: string;
  day: string;
  checkInAt: Date | null;
  checkOutAt: Date | null;
  branchName: string | null;
  source: StaffAttendanceSource;
  note: string | null;
  correctedAt: Date | null;
  correctionReason: string | null;
  correctedByName: string | null;
};

const correctedBy = aliasedTable(users, "corrected_by");

const RECORD_FIELDS = {
  id: staffAttendance.id,
  userId: staffAttendance.userId,
  day: staffAttendance.day,
  checkInAt: staffAttendance.checkInAt,
  checkOutAt: staffAttendance.checkOutAt,
  branchName: branches.name,
  source: staffAttendance.source,
  note: staffAttendance.note,
  correctedAt: staffAttendance.correctedAt,
  correctionReason: staffAttendance.correctionReason,
  correctedByName: correctedBy.displayName,
};

async function attendanceRows(where: SQL | undefined): Promise<AttendanceRecord[]> {
  return db
    .select(RECORD_FIELDS)
    .from(staffAttendance)
    .leftJoin(branches, eq(branches.id, staffAttendance.branchId))
    .leftJoin(correctedBy, eq(correctedBy.id, staffAttendance.correctedByUserId))
    .where(where)
    .orderBy(asc(staffAttendance.day));
}

type LeaveSpan = { userId: string; kind: StaffLeaveKind; part: StaffLeavePart; fromDate: string; toDate: string };

async function approvedSpans(from: string, to: string, userIds?: readonly string[]): Promise<LeaveSpan[]> {
  if (userIds && !userIds.length) return [];
  return db
    .select({ userId: staffLeaveRequests.userId, kind: staffLeaveRequests.kind, part: staffLeaveRequests.part, fromDate: staffLeaveRequests.fromDate, toDate: staffLeaveRequests.toDate })
    .from(staffLeaveRequests)
    .where(
      and(
        eq(staffLeaveRequests.status, "approved"),
        lte(staffLeaveRequests.fromDate, to),
        gte(staffLeaveRequests.toDate, from),
        userIds ? inArray(staffLeaveRequests.userId, [...userIds]) : undefined,
      ),
    );
}

function spanOn(spans: readonly LeaveSpan[], userId: string, day: string): LeaveSpan | null {
  return spans.find((s) => s.userId === userId && s.fromDate <= day && s.toDate >= day) ?? null;
}

type AttendanceDayContext = Awaited<ReturnType<typeof attendanceContext>>;

/** Minutes late; never when approved leave covers the morning (a full day or the first half). */
function lateOn(record: AttendanceRecord | null, day: string, ac: AttendanceDayContext, span: LeaveSpan | null | undefined): number | null {
  if (!record?.checkInAt || (span && span.part !== "second_half")) return null;
  return minutesLate(record.checkInAt, day, ac.zone, ac.week, ac.lateMinutes);
}

export type MyToday = { zone: string; today: string; working: boolean; record: AttendanceRecord | null; lateMinutes: number | null; leave: { part: StaffLeavePart } | null };

/** The signed-in staff member's row for today. */
export async function myToday(ctx: StaffContext, now: Date = new Date()): Promise<MyToday> {
  const ac = await attendanceContext(now);
  const [rows, spans] = await Promise.all([
    attendanceRows(and(eq(staffAttendance.userId, ctx.user.id), eq(staffAttendance.day, ac.today))),
    approvedSpans(ac.today, ac.today, [ctx.user.id]),
  ]);
  const record = rows[0] ?? null;
  const span = spans[0];
  return {
    zone: ac.zone,
    today: ac.today,
    working: isWorkingDay(ac.today, ac.week),
    record,
    lateMinutes: lateOn(record, ac.today, ac, span),
    leave: span ? { part: span.part } : null,
  };
}

export type MyDayRow = {
  day: string;
  working: boolean;
  record: AttendanceRecord | null;
  lateMinutes: number | null;
  workedMinutes: number | null;
  leave: { kind: StaffLeaveKind; part: StaffLeavePart } | null;
};

/** One row per day of the month up to today (newest first): working days, and any other day with a check in or leave. */
export async function myDays(ctx: StaffContext, month: string, now: Date = new Date()): Promise<{ zone: string; today: string; rows: MyDayRow[] }> {
  const ac = await attendanceContext(now);
  const range = monthRange(month);
  const last = range.to < ac.today ? range.to : ac.today;
  if (last < range.from) return { zone: ac.zone, today: ac.today, rows: [] };
  const [records, spans] = await Promise.all([
    attendanceRows(and(eq(staffAttendance.userId, ctx.user.id), gte(staffAttendance.day, range.from), lte(staffAttendance.day, last))),
    approvedSpans(range.from, last, [ctx.user.id]),
  ]);
  const byDay = new Map(records.map((r) => [r.day, r]));
  const rows = datesBetween(range.from, last)
    .map((day): MyDayRow => {
      const record = byDay.get(day) ?? null;
      const span = spanOn(spans, ctx.user.id, day);
      return {
        day,
        working: isWorkingDay(day, ac.week),
        record,
        lateMinutes: lateOn(record, day, ac, span),
        workedMinutes: record ? workedMinutes(record.checkInAt, record.checkOutAt) : null,
        leave: span ? { kind: span.kind, part: span.part } : null,
      };
    })
    .filter((r) => r.working || r.record || r.leave)
    .reverse();
  return { zone: ac.zone, today: ac.today, rows };
}

type StaffMember = { id: string; name: string };

/** Active staff members, by name. */
async function activeStaff(): Promise<StaffMember[]> {
  return db
    .select({ id: users.id, name: users.displayName })
    .from(users)
    .where(and(eq(users.isStaff, true), eq(users.status, "active")))
    .orderBy(asc(users.displayName));
}

export type TeamTodayRow = {
  userId: string;
  name: string;
  state: TeamDayState;
  record: AttendanceRecord | null;
  lateMinutes: number | null;
  leave: { kind: StaffLeaveKind; part: StaffLeavePart } | null;
};

/** Managers (tasks.team): every active staff member today, with the counts per state. */
export async function teamToday(ctx: StaffContext, now: Date = new Date()): Promise<{ zone: string; today: string; working: boolean; rows: TeamTodayRow[]; counts: Record<TeamDayState, number> }> {
  assertTeam(ctx);
  const ac = await attendanceContext(now);
  const [staff, records, spans] = await Promise.all([activeStaff(), attendanceRows(eq(staffAttendance.day, ac.today)), approvedSpans(ac.today, ac.today)]);
  const byUser = new Map(records.map((r) => [r.userId, r]));
  const counts: Record<TeamDayState, number> = { in: 0, out: 0, on_leave: 0, not_in: 0 };
  const rows = staff.map((member): TeamTodayRow => {
    const record = byUser.get(member.id) ?? null;
    const span = spanOn(spans, member.id, ac.today);
    const state = teamDayState({ checkInAt: record?.checkInAt ?? null, checkOutAt: record?.checkOutAt ?? null, onLeave: Boolean(span) });
    counts[state] += 1;
    return {
      userId: member.id,
      name: member.name,
      state,
      record,
      lateMinutes: lateOn(record, ac.today, ac, span),
      leave: span ? { kind: span.kind, part: span.part } : null,
    };
  });
  return { zone: ac.zone, today: ac.today, working: isWorkingDay(ac.today, ac.week), rows, counts };
}

/** Staff options for the correction form (managers). */
export async function staffChoices(ctx: StaffContext): Promise<{ value: string; label: string }[]> {
  assertTeam(ctx);
  return (await activeStaff()).map((s) => ({ value: s.id, label: s.name }));
}

// ---------------------------------------------------------------------------------------------------------------------
// Leave
// ---------------------------------------------------------------------------------------------------------------------

export type LeaveRequestItem = {
  id: string;
  userId: string;
  name: string;
  kind: StaffLeaveKind;
  fromDate: string;
  toDate: string;
  part: StaffLeavePart;
  days: number;
  reason: string | null;
  status: StaffLeaveStatus;
  decidedByName: string | null;
  decidedAt: Date | null;
  decisionNote: string | null;
  createdAt: Date;
};

const requester = aliasedTable(users, "requester");
const decider = aliasedTable(users, "decider");

const LEAVE_FIELDS = {
  id: staffLeaveRequests.id,
  userId: staffLeaveRequests.userId,
  name: requester.displayName,
  kind: staffLeaveRequests.kind,
  fromDate: staffLeaveRequests.fromDate,
  toDate: staffLeaveRequests.toDate,
  part: staffLeaveRequests.part,
  days: staffLeaveRequests.days,
  reason: staffLeaveRequests.reason,
  status: staffLeaveRequests.status,
  decidedByName: decider.displayName,
  decidedAt: staffLeaveRequests.decidedAt,
  decisionNote: staffLeaveRequests.decisionNote,
  createdAt: staffLeaveRequests.createdAt,
};

async function leaveRows(where: SQL | undefined, order: SQL[], limit: number): Promise<LeaveRequestItem[]> {
  return db
    .select(LEAVE_FIELDS)
    .from(staffLeaveRequests)
    .innerJoin(requester, eq(requester.id, staffLeaveRequests.userId))
    .leftJoin(decider, eq(decider.id, staffLeaveRequests.decidedByUserId))
    .where(where)
    .orderBy(...order)
    .limit(limit);
}

export type MyLeave = { today: string; year: number; requests: LeaveRequestItem[]; totals: YearTotals; allowance: number; maxDays: number; noticeDays: number };

/** The signed-in staff member's requests (newest first) and this year's totals per kind. */
export async function myLeave(ctx: StaffContext, now: Date = new Date()): Promise<MyLeave> {
  const today = officeDayOf(now, officeZone());
  const year = Number(today.slice(0, 4));
  const [requests, yearRows, settings] = await Promise.all([
    leaveRows(eq(staffLeaveRequests.userId, ctx.user.id), [desc(staffLeaveRequests.fromDate), desc(staffLeaveRequests.createdAt)], MY_LEAVE_LIMIT),
    db
      .select({ kind: staffLeaveRequests.kind, status: staffLeaveRequests.status, fromDate: staffLeaveRequests.fromDate, days: staffLeaveRequests.days })
      .from(staffLeaveRequests)
      .where(and(eq(staffLeaveRequests.userId, ctx.user.id), gte(staffLeaveRequests.fromDate, `${year}-01-01`), lte(staffLeaveRequests.fromDate, `${year}-12-31`))),
    getSettings(["leave.year_allowance", "leave.max_days", "leave.notice_days"]),
  ]);
  return {
    today,
    year,
    requests,
    totals: yearTotals(yearRows, year),
    allowance: settings["leave.year_allowance"],
    maxDays: settings["leave.max_days"],
    noticeDays: settings["leave.notice_days"],
  };
}

export type PendingLeaveItem = LeaveRequestItem & { takenThisYear: number };

/** Managers: requests waiting for a decision (oldest first), with the days each person already has approved this year. */
export async function pendingLeave(ctx: StaffContext): Promise<PendingLeaveItem[]> {
  assertTeam(ctx);
  const rows = await leaveRows(eq(staffLeaveRequests.status, "pending"), [asc(staffLeaveRequests.fromDate), asc(staffLeaveRequests.createdAt)], MONTH_LEAVE_LIMIT);
  if (!rows.length) return [];
  const year = Number(officeDayOf(new Date(), officeZone()).slice(0, 4));
  const taken = await db
    .select({ userId: staffLeaveRequests.userId, days: sql<string>`coalesce(sum(${staffLeaveRequests.days}), 0)` })
    .from(staffLeaveRequests)
    .where(
      and(
        eq(staffLeaveRequests.status, "approved"),
        inArray(staffLeaveRequests.userId, [...new Set(rows.map((r) => r.userId))]),
        gte(staffLeaveRequests.fromDate, `${year}-01-01`),
        lte(staffLeaveRequests.fromDate, `${year}-12-31`),
      ),
    )
    .groupBy(staffLeaveRequests.userId);
  const byUser = new Map(taken.map((t) => [t.userId, Number(t.days)]));
  return rows.map((r) => ({ ...r, takenThisYear: byUser.get(r.userId) ?? 0 }));
}

/** Managers: how many requests wait for them (home card; one's own request is decided by another manager). */
export async function countPendingLeave(ctx: StaffContext): Promise<number> {
  assertTeam(ctx);
  const [row] = await db.select({ n: count() }).from(staffLeaveRequests).where(and(eq(staffLeaveRequests.status, "pending"), ne(staffLeaveRequests.userId, ctx.user.id)));
  return row?.n ?? 0;
}

export type ApprovedLeaveItem = { id: string; name: string; fromDate: string; toDate: string; part: StaffLeavePart; days: number; kind: StaffLeaveKind | null };

/** Approved leave touching a month, for every staff member (name and dates; the kind only for managers). */
export async function approvedLeaveInMonth(ctx: StaffContext, month: string): Promise<ApprovedLeaveItem[]> {
  const range = monthRange(month);
  const rows = await leaveRows(
    and(eq(staffLeaveRequests.status, "approved"), lte(staffLeaveRequests.fromDate, range.to), gte(staffLeaveRequests.toDate, range.from)),
    [asc(staffLeaveRequests.fromDate), asc(requester.displayName)],
    MONTH_LEAVE_LIMIT,
  );
  const manager = staffCan(ctx, TEAM_PERMISSION);
  return rows.map((r) => ({ id: r.id, name: r.name, fromDate: r.fromDate, toDate: r.toDate, part: r.part, days: r.days, kind: manager ? r.kind : null }));
}

export type CalendarLeave = { id: string; name: string; fromDate: string; toDate: string; part: StaffLeavePart };

/** Office calendar: approved leave touching the range (name, dates and part only; never the kind or the reason). */
export async function leaveForRange(from: string, to: string, limit: number): Promise<CalendarLeave[]> {
  return db
    .select({ id: staffLeaveRequests.id, name: users.displayName, fromDate: staffLeaveRequests.fromDate, toDate: staffLeaveRequests.toDate, part: staffLeaveRequests.part })
    .from(staffLeaveRequests)
    .innerJoin(users, eq(users.id, staffLeaveRequests.userId))
    .where(and(eq(staffLeaveRequests.status, "approved"), lte(staffLeaveRequests.fromDate, to), gte(staffLeaveRequests.toDate, from)))
    .orderBy(asc(staffLeaveRequests.fromDate), asc(users.displayName), asc(staffLeaveRequests.id))
    .limit(limit);
}

// ---------------------------------------------------------------------------------------------------------------------
// Month sheet
// ---------------------------------------------------------------------------------------------------------------------

export type SheetRow = {
  day: string;
  name: string;
  working: boolean;
  record: AttendanceRecord | null;
  lateMinutes: number | null;
  workedMinutes: number | null;
  leave: { kind: StaffLeaveKind; part: StaffLeavePart } | null;
};

/** Managers: one row per staff member per day of the month (up to today), active staff plus anyone with a row. */
export async function monthSheet(ctx: StaffContext, month: string, now: Date = new Date()): Promise<{ zone: string; rows: SheetRow[]; staffCount: number }> {
  assertTeam(ctx);
  const ac = await attendanceContext(now);
  const range = monthRange(month);
  const last = range.to < ac.today ? range.to : ac.today;
  if (last < range.from) return { zone: ac.zone, rows: [], staffCount: 0 };
  const [staff, records, spans] = await Promise.all([
    activeStaff(),
    attendanceRows(and(gte(staffAttendance.day, range.from), lte(staffAttendance.day, last))),
    approvedSpans(range.from, last),
  ]);
  const people = new Map(staff.map((s) => [s.id, s.name]));
  const missing = [...new Set([...records.map((r) => r.userId), ...spans.map((s) => s.userId)])].filter((id) => !people.has(id));
  if (missing.length) {
    const extra = await db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, missing));
    extra.forEach((u) => people.set(u.id, u.name));
  }
  const byKey = new Map(records.map((r) => [`${r.userId}:${r.day}`, r]));
  const ordered = [...people.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const rows: SheetRow[] = [];
  for (const day of datesBetween(range.from, last)) {
    const working = isWorkingDay(day, ac.week);
    for (const [userId, name] of ordered) {
      const record = byKey.get(`${userId}:${day}`) ?? null;
      const span = spanOn(spans, userId, day);
      rows.push({
        day,
        name,
        working,
        record,
        lateMinutes: lateOn(record, day, ac, span),
        workedMinutes: record ? workedMinutes(record.checkInAt, record.checkOutAt) : null,
        leave: span ? { kind: span.kind, part: span.part } : null,
      });
    }
  }
  return { zone: ac.zone, rows, staffCount: ordered.length };
}
