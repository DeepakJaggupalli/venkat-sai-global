/**
 * Zod schemas for training batches and attendance (client-safe: no server imports). Dates are YYYY-MM-DD, class
 * times "HH:MM"; JSON payloads arrive as `records:json` / `results:json` (see lib/actions formDataToObject).
 */
import { z } from "zod";

import { f } from "@/lib/validation";
import { isoDate, optionalIsoDate, uuidList, type FormOutput } from "@/modules/organizations/schemas";

import { ATTENDANCE_STATUSES } from "./constants";
import { CLASS_TIME_RE, daysBetween, ISO_WEEKDAYS, MAX_TIMETABLE_DAYS } from "./timetable";

/** Most trainees one register save, trade-test grid or certificate run takes (batches are normally 10 to 40). */
export const MAX_REGISTER_ROWS = 300;
export const MAX_BATCH_PICKS = 100;
export const MAX_ENROL_PICKS = 50;

const optionalClassTime = (label: string) =>
  z
    .string()
    .trim()
    .regex(CLASS_TIME_RE, `${label}: use the time picker (HH:MM)`)
    .optional();

const zoneField = z.string().trim().max(64).optional();

const dayFlags = Object.fromEntries(ISO_WEEKDAYS.map((d) => [`day${d}`, f.bool()])) as Record<`day${(typeof ISO_WEEKDAYS)[number]}`, ReturnType<typeof f.bool>>;

/**
 * Trade and timetable card. Seven checkboxes (day1 = Monday ... day7 = Sunday) become `classDays`; no box ticked
 * means no fixed timetable and is stored as null, never as an empty array.
 */
export const batchTimetableSchema = z
  .object({
    batchId: f.uuid(),
    trade: f.optionalText(80),
    tradeSlug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Choose a trade from the list")
      .optional(),
    classStartTime: optionalClassTime("Class starts"),
    classEndTime: optionalClassTime("Class ends"),
    ...dayFlags,
  })
  .superRefine((v, ctx) => {
    if (v.classEndTime && !v.classStartTime) ctx.addIssue({ code: "custom", path: ["classStartTime"], message: "Enter the start time as well" });
    if (v.classEndTime && v.classStartTime && v.classEndTime <= v.classStartTime) ctx.addIssue({ code: "custom", path: ["classEndTime"], message: "The class must end after it starts" });
  })
  .transform(({ batchId, trade, tradeSlug, classStartTime, classEndTime, ...days }) => {
    const classDays = ISO_WEEKDAYS.filter((d) => days[`day${d}`]);
    return {
      batchId,
      trade: trade || null,
      tradeSlug: tradeSlug || null,
      classDays: classDays.length ? [...classDays] : null,
      classStartTime: classStartTime || null,
      classEndTime: classEndTime || null,
    };
  });
export type BatchTimetableInput = z.output<typeof batchTimetableSchema>;

/** One day's register for a Venkat Sai batch: every trainee once, each with a status. */
export const dayAttendanceSchema = z.object({
  batchId: f.uuid(),
  sessionDate: isoDate("Class date"),
  topic: f.optionalText(200),
  records: z
    .array(z.object({ enrolmentId: f.uuid(), status: f.enumOf(ATTENDANCE_STATUSES) }), { error: "Mark at least one trainee" })
    .min(1, "Mark at least one trainee")
    .max(MAX_REGISTER_ROWS, `Save at most ${MAX_REGISTER_ROWS} trainees at a time`)
    .refine((list) => new Set(list.map((r) => r.enrolmentId)).size === list.length, "Each trainee can be marked once a day"),
});
export type DayAttendanceInput = FormOutput<typeof dayAttendanceSchema>;

export const enrolLearnersSchema = z.object({
  batchId: f.uuid(),
  candidateIds: uuidList(MAX_ENROL_PICKS).refine((v) => v.length > 0, "Choose at least one person"),
});
export type EnrolLearnersInput = FormOutput<typeof enrolLearnersSchema>;

/** The batch's final trade test for the ticked trainees (the action turns the local time into an instant). */
export const batchTradeTestScheduleSchema = z
  .object({
    batchId: f.uuid(),
    enrolmentIds: uuidList(MAX_BATCH_PICKS).refine((v) => v.length > 0, "Choose at least one trainee"),
    assessmentCentreId: f.optionalUuid(),
    location: f.optionalText(300),
    scheduledAtLocal: f.dateTimeLocal(),
    timezone: zoneField,
    browserTimeZone: zoneField,
    process: f.optionalText(120),
    position: f.optionalText(60),
    standardReference: f.optionalText(200),
    materialDetails: f.optionalText(500),
    assessorUserId: f.optionalUuid(),
    assessorName: f.optionalText(120),
    maxScore: z.preprocess((v) => (v === undefined || v === "" ? undefined : v), z.coerce.number({ error: "Enter a number" }).positive("Must be more than 0").max(100_000).optional()),
  })
  .refine((v) => !!v.assessmentCentreId || !!v.location, { path: ["assessmentCentreId"], message: "Choose an assessment centre or enter the venue" });
export type BatchTradeTestScheduleInput = FormOutput<typeof batchTradeTestScheduleSchema>;

const optionalScore = z.preprocess((v) => (v === undefined || v === null || v === "" ? undefined : v), z.coerce.number({ error: "Enter a number" }).min(0).max(100_000).optional());

/** Results grid: an empty result leaves that row unchanged (it may still be published). */
export const batchTradeTestResultsSchema = z.object({
  batchId: f.uuid(),
  publish: f.bool(),
  results: z
    .array(
      z
        .object({
          assessmentId: f.uuid(),
          result: z.enum(["pass", "fail", "retest", ""], { error: "Choose the result" }),
          score: optionalScore,
          maxScore: optionalScore.refine((v) => v === undefined || v > 0, "Must be more than 0"),
        })
        .refine((r) => r.score === undefined || r.maxScore === undefined || r.score <= r.maxScore, { path: ["score"], message: "The score cannot exceed the maximum" }),
      { error: "Nothing to save" },
    )
    .min(1, "Nothing to save")
    .max(MAX_BATCH_PICKS)
    .refine((list) => new Set(list.map((r) => r.assessmentId)).size === list.length, "Each trade test can appear once"),
});
export type BatchTradeTestResultsInput = FormOutput<typeof batchTradeTestResultsSchema>;

export const attendanceCertificatesSchema = z.object({
  batchId: f.uuid(),
  enrolmentIds: uuidList(MAX_BATCH_PICKS).refine((v) => v.length > 0, "Choose at least one trainee"),
  approveNow: f.bool(),
});
export type AttendanceCertificatesInput = FormOutput<typeof attendanceCertificatesSchema>;

/** Attendance sheet PDF query: a date range of at most 62 days (defaults are filled in by the route). */
export const attendanceSheetQuerySchema = z
  .object({
    from: optionalIsoDate(),
    to: optionalIsoDate(),
    blank: f.bool(),
  })
  .refine((v) => !v.from || !v.to || v.to >= v.from, { path: ["to"], message: "The end date is before the start date" })
  .refine((v) => !v.from || !v.to || daysBetween(v.from, v.to) < MAX_TIMETABLE_DAYS, { path: ["to"], message: `Print at most ${MAX_TIMETABLE_DAYS} days at a time` });
export type AttendanceSheetQuery = z.output<typeof attendanceSheetQuerySchema>;

/** `?date=` of the day register (blank = today in the batch's time zone). */
export const dayParamSchema = optionalIsoDate();
