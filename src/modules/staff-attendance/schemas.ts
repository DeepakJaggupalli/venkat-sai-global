/**
 * Staff attendance and leave forms (client-safe zod). Dates are YYYY-MM-DD office days; times are "HH:MM" (24-hour)
 * in the office time zone. Lengths mirror the CHECK constraints, which stay the safety net. Ids of the person and the
 * day come from the session for one's own row, never from the form; the settings rules (longest leave, notice) are
 * checked in the service.
 */
import { z } from "zod";

import { STAFF_ATTENDANCE_NOTE_MAX, STAFF_LEAVE_KINDS, STAFF_LEAVE_PARTS, STAFF_LEAVE_REASON_MAX } from "@/db/schema/staff-attendance";
import { f, isCalendarDay } from "@/lib/validation";

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blank, schema.optional());
const maxText = (max: number) => z.string().trim().max(max, `Use up to ${max} characters`);

/** Years 2000 to 2099 only, so a mistyped year never reaches the date columns. */
const isoDay = (message = "Enter a valid date") =>
  z
    .string({ error: message })
    .trim()
    .regex(/^20\d{2}-\d{2}-\d{2}$/, message)
    .refine(isCalendarDay, message);

const clock = z
  .string()
  .trim()
  .regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, "Enter the time as HH:MM, for example 09:30 or 18:05");

export const CORRECTION_REASON_MAX = 200;
export const DECISION_NOTE_MAX = 500;

export const attendanceNoteSchema = z.object({
  note: optional(maxText(STAFF_ATTENDANCE_NOTE_MAX)),
});
export type AttendanceNoteInput = z.output<typeof attendanceNoteSchema>;

/** A manager sets the check in and check out of one person's day (blank = none) and says why. */
export const correctDaySchema = z
  .object({
    userId: f.uuid(),
    day: isoDay(),
    checkIn: optional(clock),
    checkOut: optional(clock),
    reason: z.string({ error: "Say why the day is corrected" }).trim().min(1, "Say why the day is corrected").max(CORRECTION_REASON_MAX, `Use up to ${CORRECTION_REASON_MAX} characters`),
  })
  .superRefine((v, ctx) => {
    if (v.checkOut && !v.checkIn) ctx.addIssue({ code: "custom", path: ["checkIn"], message: "Enter the check in time too" });
    if (v.checkIn && v.checkOut && v.checkOut < v.checkIn) ctx.addIssue({ code: "custom", path: ["checkOut"], message: "Check out must be after check in" });
  });
export type CorrectDayInput = z.output<typeof correctDaySchema>;

export const leaveRequestSchema = z
  .object({
    kind: f.enumOf(STAFF_LEAVE_KINDS, "Choose the kind of leave"),
    fromDate: isoDay("Enter the first day"),
    toDate: optional(isoDay("Enter the last day")),
    part: f.enumOf(STAFF_LEAVE_PARTS, "Choose full days or half a day"),
    reason: optional(maxText(STAFF_LEAVE_REASON_MAX)),
  })
  .transform((v) => ({ ...v, toDate: v.toDate ?? v.fromDate }))
  .superRefine((v, ctx) => {
    if (v.toDate < v.fromDate) ctx.addIssue({ code: "custom", path: ["toDate"], message: "The last day cannot be before the first day" });
    if (v.part !== "full" && v.toDate !== v.fromDate) ctx.addIssue({ code: "custom", path: ["part"], message: "Half a day is for a single day: use the same first and last day" });
  });
export type LeaveRequestInput = z.output<typeof leaveRequestSchema>;

export const leaveDecisionSchema = z.object({
  id: f.uuid(),
  decision: f.enumOf(["approve", "decline"] as const, "Choose approve or decline"),
  note: optional(maxText(DECISION_NOTE_MAX)),
});
export type LeaveDecisionInput = z.output<typeof leaveDecisionSchema>;

export const leaveIdSchema = z.object({ id: f.uuid() });

/** ?month=YYYY-MM (invalid = this month). */
export const monthParamSchema = z
  .string()
  .regex(/^20\d{2}-(0[1-9]|1[0-2])$/)
  .optional()
  .catch(undefined);

/** Attendance page tabs. */
export const attendanceTabSchema = z.enum(["mine", "team"]).catch("mine");

/** Leave page tabs. */
export const leaveTabSchema = z.enum(["mine", "decide", "month"]).catch("mine");
