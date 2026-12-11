import { describe, expect, it } from "vitest";

import {
  attendanceCertificateCheck,
  attendanceSentence,
  attendanceSummary,
  clampMinPercent,
  dayRegisterMarks,
  dayRegisterProblem,
  enrolmentResultFromTradeTest,
  joinedBy,
  tradeTestPlan,
} from "./batch-days-rules";
import { attendanceSheetQuerySchema, batchTimetableSchema, batchTradeTestResultsSchema, batchTradeTestScheduleSchema, dayAttendanceSchema, enrolLearnersSchema } from "./batch-days-schemas";
import { classDaysLabel, classDaysOf, classTimeParts, classTimeText, daysBetween, isClassDay, isoWeekday, plannedClassDates, sheetPeriods, weekStart, weekdayName } from "./timetable";

const BATCH = "0b9f6f3e-9a54-4d2c-8a0f-8f5b8d1f2a11";
const E1 = "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const E2 = "4a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

describe("timetable", () => {
  const weekdays = { startsOn: "2026-12-01", endsOn: "2026-12-31", classDays: [1, 2, 3, 4, 5, 6] };

  it("knows ISO weekdays, week starts and day counts", () => {
    expect(isoWeekday("2026-12-07")).toBe(1);
    expect(isoWeekday("2026-12-13")).toBe(7);
    expect(weekStart("2026-12-13")).toBe("2026-12-07");
    expect(daysBetween("2026-12-01", "2026-12-31")).toBe(30);
    expect(classDaysOf({ classDays: [3, 1, 3, 9] })).toEqual([1, 3]);
    expect(classDaysOf({ classDays: null })).toEqual([]);
  });

  it("counts only class days inside the batch dates, any day without a fixed timetable", () => {
    expect(isClassDay(weekdays, "2026-12-07")).toBe(true);
    expect(isClassDay(weekdays, "2026-12-13")).toBe(false);
    expect(isClassDay(weekdays, "2026-11-30")).toBe(false);
    expect(isClassDay({ ...weekdays, classDays: null }, "2026-12-13")).toBe(true);
  });

  it("lists planned class dates clipped to the batch and capped at 62", () => {
    const week = plannedClassDates(weekdays, { from: "2026-12-07", to: "2026-12-13" });
    expect(week).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"]);
    expect(plannedClassDates(weekdays, { from: "2026-11-25", to: "2026-12-02" })).toEqual(["2026-12-01", "2026-12-02"]);
    expect(plannedClassDates({ startsOn: null, endsOn: null, classDays: null }, { from: "2026-01-01", to: "2026-12-31" })).toHaveLength(62);
  });

  it("names days and times in the reader's language", () => {
    expect(weekdayName(1, "en-GB", "long")).toBe("Monday");
    expect(classDaysLabel([1, 3, 5], "en-GB")).toBe("Mon, Wed and Fri");
    expect(classDaysLabel(null, "en-GB")).toBe("");
    expect(classDaysLabel([1], "hi-IN", "long")).not.toBe("Monday");
    expect(classTimeParts(null, "13:00", "en-GB")).toBeNull();
    expect(classTimeParts("09:00", null, "en-GB")).toMatchObject({ start: expect.stringMatching(/^0?9:00/), end: null });
    expect(classTimeText("09:00", "13:00")).toBe("09:00 to 13:00");
    expect(classTimeText("09:00", null)).toBe("From 09:00");
  });
});

describe("attendance rules", () => {
  const summary = attendanceSummary(["present", "present", "late", "absent", "excused"]);

  it("summarises days with leave left out of the percentage", () => {
    expect(summary).toMatchObject({ attended: 3, present: 2, late: 1, absent: 1, excused: 1, counted: 4, percent: 75 });
    expect(attendanceSentence(summary)).toBe("3 of 4 class days (75%)");
    expect(attendanceSentence(attendanceSummary(["present"]))).toBe("1 of 1 class day (100%)");
    expect(attendanceSentence(attendanceSummary(["excused"]))).toBeNull();
    expect(dayRegisterMarks([{ enrolmentId: E1, status: "late" }])).toEqual({ [E1]: "late" });
  });

  it("offers a certificate of attendance only to finished trainees with counted days at or above the minimum", () => {
    const ok = { enrolmentStatus: "completed" as const, batchStatus: "in_progress" as const, summary, minPercent: 0 };
    expect(attendanceCertificateCheck(ok)).toEqual({ ok: true });
    expect(attendanceCertificateCheck({ ...ok, enrolmentStatus: "in_progress", batchStatus: "completed" })).toEqual({ ok: true });
    expect(attendanceCertificateCheck({ ...ok, enrolmentStatus: "dropped" })).toMatchObject({ ok: false, reason: "not_attending" });
    expect(attendanceCertificateCheck({ ...ok, enrolmentStatus: "in_progress" })).toMatchObject({ ok: false, reason: "not_finished" });
    expect(attendanceCertificateCheck({ ...ok, summary: attendanceSummary([]) })).toMatchObject({ ok: false, reason: "no_days" });
    expect(attendanceCertificateCheck({ ...ok, minPercent: 80 })).toMatchObject({ ok: false, reason: "below_minimum" });
  });

  it("clamps the minimum-percent setting", () => {
    expect(clampMinPercent(75)).toBe(75);
    expect(clampMinPercent("80")).toBe(80);
    expect(clampMinPercent(140)).toBe(100);
    expect(clampMinPercent(-5)).toBe(0);
    expect(clampMinPercent("x")).toBe(0);
    expect(clampMinPercent(null)).toBe(0);
  });
});

describe("trade test rules", () => {
  const latest = (status: "scheduled" | "completed" | "cancelled" | "no_show", result: "pending" | "pass" | "fail" | "retest" = "pending") => ({ id: E1, status, result, retestAvailableFrom: null });

  it("plans a first test, a chained retest or a skip", () => {
    expect(tradeTestPlan(null)).toEqual({ action: "schedule" });
    expect(tradeTestPlan(latest("cancelled"))).toEqual({ action: "schedule" });
    expect(tradeTestPlan(latest("no_show"))).toEqual({ action: "schedule" });
    expect(tradeTestPlan(latest("scheduled"))).toEqual({ action: "skip", reason: "scheduled" });
    expect(tradeTestPlan(latest("completed", "pass"))).toEqual({ action: "skip", reason: "passed" });
    expect(tradeTestPlan(latest("completed", "fail"))).toEqual({ action: "retest", retestOfAssessmentId: E1 });
    expect(tradeTestPlan(latest("completed", "retest"))).toEqual({ action: "retest", retestOfAssessmentId: E1 });
    expect(tradeTestPlan(latest("completed"))).toEqual({ action: "skip", reason: "awaiting_result" });
  });

  it("sets the enrolment result only for Venkat Sai assessed courses, never overwriting a pass", () => {
    const base = { certificationType: "venkat_sai_assessment" as const, hasCourseAssessments: false, currentResultStatus: "pending" as const };
    expect(enrolmentResultFromTradeTest({ ...base, result: "pass" })).toBe("passed");
    expect(enrolmentResultFromTradeTest({ ...base, result: "fail" })).toBe("failed");
    expect(enrolmentResultFromTradeTest({ ...base, result: "retest" })).toBeNull();
    expect(enrolmentResultFromTradeTest({ ...base, result: "pass", currentResultStatus: "failed" })).toBe("passed");
    expect(enrolmentResultFromTradeTest({ ...base, result: "fail", currentResultStatus: "passed" })).toBeNull();
    expect(enrolmentResultFromTradeTest({ ...base, result: "fail", currentResultStatus: "failed" })).toBeNull();
    expect(enrolmentResultFromTradeTest({ ...base, result: "pass", hasCourseAssessments: true })).toBeNull();
    expect(enrolmentResultFromTradeTest({ ...base, result: "pass", certificationType: "completion_only" })).toBeNull();
  });
});

describe("batch day schemas", () => {
  // Form actions drop blank fields before parsing (src/lib/actions.ts), so a cleared field arrives as undefined.
  it("turns no ticked day into null, never an empty list", () => {
    const none = batchTimetableSchema.parse({ batchId: BATCH });
    expect(none).toEqual({ batchId: BATCH, trade: null, tradeSlug: null, classDays: null, classStartTime: null, classEndTime: null });
    const some = batchTimetableSchema.parse({ batchId: BATCH, trade: "Pipe welder", tradeSlug: "welder", day1: "on", day3: "on", classStartTime: "09:00", classEndTime: "13:00" });
    expect(some).toMatchObject({ trade: "Pipe welder", tradeSlug: "welder", classDays: [1, 3], classStartTime: "09:00", classEndTime: "13:00" });
  });

  it("rejects a class that ends before it starts or has no start", () => {
    expect(batchTimetableSchema.safeParse({ batchId: BATCH, classStartTime: "13:00", classEndTime: "09:00" }).success).toBe(false);
    expect(batchTimetableSchema.safeParse({ batchId: BATCH, classEndTime: "09:00" }).success).toBe(false);
    expect(batchTimetableSchema.safeParse({ batchId: BATCH, tradeSlug: "Not A Slug" }).success).toBe(false);
  });

  it("checks a day's register", () => {
    const records = [
      { enrolmentId: E1, status: "present" },
      { enrolmentId: E2, status: "excused" },
    ];
    expect(dayAttendanceSchema.safeParse({ batchId: BATCH, sessionDate: "2026-12-10", records }).success).toBe(true);
    expect(dayAttendanceSchema.safeParse({ batchId: BATCH, sessionDate: "2026-12-10", records: [] }).success).toBe(false);
    expect(dayAttendanceSchema.safeParse({ batchId: BATCH, sessionDate: "2026-12-10", records: [records[0], records[0]] }).success).toBe(false);
    expect(dayAttendanceSchema.safeParse({ batchId: BATCH, sessionDate: "2026-12-10", records: [{ enrolmentId: E1, status: "maybe" }] }).success).toBe(false);
  });

  it("needs at least one learner and a venue for the trade test", () => {
    expect(enrolLearnersSchema.safeParse({ batchId: BATCH, candidateIds: [] }).success).toBe(false);
    expect(enrolLearnersSchema.safeParse({ batchId: BATCH, candidateIds: [E1] }).success).toBe(true);
    const test = { batchId: BATCH, enrolmentIds: [E1], scheduledAtLocal: "2026-12-20T10:00" };
    expect(batchTradeTestScheduleSchema.safeParse(test).success).toBe(false);
    expect(batchTradeTestScheduleSchema.safeParse({ ...test, location: "Autonagar workshop" }).success).toBe(true);
  });

  it("checks trade test results: blank rows publish only, scores within the maximum", () => {
    const parsed = batchTradeTestResultsSchema.parse({ batchId: BATCH, publish: "on", results: [{ assessmentId: E1, result: "pass", score: "42", maxScore: "50" }, { assessmentId: E2, result: "" }] });
    expect(parsed.publish).toBe(true);
    expect(parsed.results[0]).toMatchObject({ result: "pass", score: 42, maxScore: 50 });
    expect(batchTradeTestResultsSchema.safeParse({ batchId: BATCH, results: [{ assessmentId: E1, result: "pass", score: "60", maxScore: "50" }] }).success).toBe(false);
    expect(batchTradeTestResultsSchema.safeParse({ batchId: BATCH, results: [{ assessmentId: E1, result: "great" }] }).success).toBe(false);
  });

  it("limits an attendance sheet to 62 days in order", () => {
    expect(attendanceSheetQuerySchema.safeParse({ from: "2026-12-01", to: "2026-12-31" }).success).toBe(true);
    expect(attendanceSheetQuerySchema.safeParse({ from: "2026-12-31", to: "2026-12-01" }).success).toBe(false);
    expect(attendanceSheetQuerySchema.safeParse({ from: "2026-10-01", to: "2026-12-31" }).success).toBe(false);
    expect(attendanceSheetQuerySchema.parse({ blank: "1" }).blank).toBe(true);
  });
});

describe("whole-batch sheet periods", () => {
  it("covers a long batch in periods of at most 62 days, never cutting it short", () => {
    expect(sheetPeriods({ startsOn: "2026-09-01", endsOn: "2026-11-30" }, null, "2026-12-11")).toEqual([
      { from: "2026-09-01", to: "2026-11-01" },
      { from: "2026-11-02", to: "2026-11-30" },
    ]);
    expect(sheetPeriods({ startsOn: "2026-12-01", endsOn: "2026-12-31" }, null, "2026-12-11")).toEqual([{ from: "2026-12-01", to: "2026-12-31" }]);
    // No dates: from the first saved day (or today) to today.
    expect(sheetPeriods({ startsOn: null, endsOn: null }, "2026-12-01", "2026-12-11")).toEqual([{ from: "2026-12-01", to: "2026-12-11" }]);
    expect(sheetPeriods({ startsOn: null, endsOn: null }, null, "2026-12-11")).toEqual([{ from: "2026-12-11", to: "2026-12-11" }]);
  });
});

describe("day register completeness", () => {
  const TZ = "Asia/Kolkata";
  // 20 Nov 2026, 10:00 in India.
  const lateJoin = new Date("2026-11-20T04:30:00Z");
  const learners = [
    { enrolmentId: E1, confirmedAt: new Date("2026-10-30T04:30:00Z") },
    { enrolmentId: E2, confirmedAt: lateJoin },
  ];

  it("counts a trainee from the day their place was confirmed, in the batch's time zone", () => {
    expect(joinedBy(lateJoin, "2026-11-19", TZ)).toBe(false);
    expect(joinedBy(lateJoin, "2026-11-20", TZ)).toBe(true);
    // 23:00 UTC on 19 Nov is already 20 Nov in India.
    expect(joinedBy(new Date("2026-11-19T23:00:00Z"), "2026-11-20", TZ)).toBe(true);
    expect(joinedBy(null, "2026-11-01", TZ)).toBe(true);
  });

  it("refuses marks for a day before the trainee joined", () => {
    expect(dayRegisterProblem({ learners, marked: [E1, E2], date: "2026-11-05", timeZone: TZ })).toMatch(/had not joined/);
    expect(dayRegisterProblem({ learners, marked: [E1], date: "2026-11-05", timeZone: TZ })).toBeNull();
  });

  it("refuses a partial register, so an unmarked day can never lift someone's figure", () => {
    expect(dayRegisterProblem({ learners, marked: [E1], date: "2026-11-25", timeZone: TZ })).toMatch(/Mark every trainee before saving \(1 not marked\)/);
    expect(dayRegisterProblem({ learners, marked: [E1, E2], date: "2026-11-25", timeZone: TZ })).toBeNull();
  });
});
