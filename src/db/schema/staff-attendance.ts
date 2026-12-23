/**
 * Staff attendance and leave (hr.attendance, hr.leave). Layer 71 — after core (users) and branches (62); imports
 * nothing from a later layer.
 *
 *  - staff_attendance: one row per staff member per office day (the day in the office time zone): when they checked
 *    in and out, at which branch, and an optional short note. A manager (tasks.team) may correct a day; the reason
 *    and who corrected it are kept and audited. No location, photo or device data is collected (privacy by design):
 *    the check in is a button press by the signed-in staff member.
 *  - staff_leave_requests: a staff member asks for leave (one day, part of a day or a date range); a manager
 *    approves or declines it with a note, and the requester may cancel while it is pending (or an approved leave that
 *    has not started). Approved leave shows on the office calendar as "On leave" with the name only, never the kind
 *    or the reason. The reason is private to the requester and managers. `days` is worked out by the module from
 *    the office week and the office holidays (office-hours) when the request is made, and kept for the year totals.
 */
import { sql } from "drizzle-orm";
import { check, date, index, numeric, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps, tstz } from "./_shared";
import { branches } from "./branches";
import { users } from "./core";

/** self = the staff member pressed Check in / Check out · manager = entered or corrected by a manager. */
export const STAFF_ATTENDANCE_SOURCES = ["self", "manager"] as const;
export type StaffAttendanceSource = (typeof STAFF_ATTENDANCE_SOURCES)[number];

/** Kinds of leave (labels in src/modules/staff-attendance; the office's own leave rules are not assumed). */
export const STAFF_LEAVE_KINDS = ["casual", "sick", "earned", "unpaid", "comp_off", "other"] as const;
export type StaffLeaveKind = (typeof STAFF_LEAVE_KINDS)[number];

/** full = whole days · first_half / second_half = half of a single day. */
export const STAFF_LEAVE_PARTS = ["full", "first_half", "second_half"] as const;
export type StaffLeavePart = (typeof STAFF_LEAVE_PARTS)[number];

export const STAFF_LEAVE_STATUSES = ["pending", "approved", "declined", "cancelled"] as const;
export type StaffLeaveStatus = (typeof STAFF_LEAVE_STATUSES)[number];

export const STAFF_ATTENDANCE_NOTE_MAX = 200;
export const STAFF_LEAVE_REASON_MAX = 500;

export const staffAttendance = pgTable(
  "staff_attendance",
  {
    id: pk(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Office day (office time zone), YYYY-MM-DD. */
    day: date({ mode: "string" }).notNull(),
    checkInAt: tstz(),
    checkOutAt: tstz(),
    /** Branch worked at that day (defaults to the staff member's branch). */
    branchId: uuid().references(() => branches.id, { onDelete: "set null" }),
    source: text({ enum: STAFF_ATTENDANCE_SOURCES }).notNull().default("self"),
    /** Short note by the staff member, e.g. "Field visit to the ITI in the morning". */
    note: text(),
    correctedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    correctedAt: tstz(),
    correctionReason: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("staff_attendance_user_day_uq").on(t.userId, t.day),
    index("staff_attendance_day_idx").on(t.day),
    index("staff_attendance_branch_idx").on(t.branchId, t.day),
    index("staff_attendance_corrected_by_idx").on(t.correctedByUserId),
    check("staff_attendance_times_chk", sql`${t.checkOutAt} is null or (${t.checkInAt} is not null and ${t.checkOutAt} >= ${t.checkInAt})`),
    check("staff_attendance_note_chk", sql`${t.note} is null or char_length(${t.note}) <= 200`),
    check("staff_attendance_correction_chk", sql`${t.correctedAt} is null or (${t.correctionReason} is not null and btrim(${t.correctionReason}) <> '')`),
    check("staff_attendance_correction_len_chk", sql`${t.correctionReason} is null or char_length(${t.correctionReason}) <= 200`),
  ],
);

export const staffLeaveRequests = pgTable(
  "staff_leave_requests",
  {
    id: pk(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text({ enum: STAFF_LEAVE_KINDS }).notNull(),
    fromDate: date({ mode: "string" }).notNull(),
    toDate: date({ mode: "string" }).notNull(),
    part: text({ enum: STAFF_LEAVE_PARTS }).notNull().default("full"),
    /** Working days counted when the request was made (0.5 for half a day). */
    days: numeric({ precision: 5, scale: 1, mode: "number" }).notNull(),
    /** Private to the requester and managers; never on the calendar. */
    reason: text(),
    status: text({ enum: STAFF_LEAVE_STATUSES }).notNull().default("pending"),
    decidedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    decidedAt: tstz(),
    /** Manager's note to the requester. */
    decisionNote: text(),
    cancelledAt: tstz(),
    ...timestamps,
  },
  (t) => [
    index("staff_leave_requests_user_idx").on(t.userId, t.fromDate),
    index("staff_leave_requests_status_idx").on(t.status, t.fromDate),
    index("staff_leave_requests_dates_idx").on(t.fromDate, t.toDate).where(sql`${t.status} = 'approved'`),
    index("staff_leave_requests_decided_by_idx").on(t.decidedByUserId),
    check("staff_leave_requests_dates_chk", sql`${t.toDate} >= ${t.fromDate}`),
    check("staff_leave_requests_part_chk", sql`${t.part} = 'full' or ${t.toDate} = ${t.fromDate}`),
    check("staff_leave_requests_days_chk", sql`${t.days} >= 0 and ${t.days} <= 366`),
    check("staff_leave_requests_reason_chk", sql`${t.reason} is null or char_length(${t.reason}) <= 500`),
    check("staff_leave_requests_note_chk", sql`${t.decisionNote} is null or char_length(${t.decisionNote}) <= 500`),
    check("staff_leave_requests_decided_chk", sql`${t.status} not in ('approved', 'declined') or ${t.decidedAt} is not null`),
    check("staff_leave_requests_cancelled_chk", sql`${t.status} <> 'cancelled' or ${t.cancelledAt} is not null`),
  ],
);
