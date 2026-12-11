/**
 * Pure rules for training batches and attendance (client-safe; unit-tested in batch-days-rules.test.ts): the
 * attendance summary and its printed sentence, when a certificate of attendance may be offered, how a final trade
 * test result feeds the enrolment result, and which trainees still need a trade test.
 */
import type { AttendanceStatus, BatchStatus, CourseCertificationType, EnrolmentResultStatus, EnrolmentStatus, SkillAssessmentResult, SkillAssessmentStatus } from "@/db/schema/training";

import { computeAttendancePercent, todayInZone } from "./rules";

/** Enrolments attendance is taken for (the same set as attendance.ts). */
export const REGISTER_STATUSES = ["confirmed", "in_progress", "completed"] as const satisfies readonly EnrolmentStatus[];

/** The day register's four choices, in screen order; "excused" is shown as "On leave". */
export const DAY_REGISTER_STATUSES = ["present", "late", "absent", "excused"] as const satisfies readonly AttendanceStatus[];

export const ATTENDANCE_STATUS_ADMIN_LABELS: Record<AttendanceStatus, string> = { present: "Present", late: "Late", absent: "Absent", excused: "On leave" };

/** One letter per status on the printed attendance sheet. */
export const ATTENDANCE_MARK: Record<AttendanceStatus, "P" | "L" | "A" | "E"> = { present: "P", late: "L", absent: "A", excused: "E" };

export type AttendanceSummary = {
  /** Present + late. */
  attended: number;
  present: number;
  late: number;
  absent: number;
  /** On leave: left out of the percentage. */
  excused: number;
  /** Class days that count (every day except leave). */
  counted: number;
  /** Same maths as rules.computeAttendancePercent; null when nothing counts yet. */
  percent: number | null;
};

export function attendanceSummary(statuses: readonly AttendanceStatus[]): AttendanceSummary {
  const n = (s: AttendanceStatus) => statuses.filter((x) => x === s).length;
  const present = n("present");
  const late = n("late");
  const absent = n("absent");
  const excused = n("excused");
  return { attended: present + late, present, late, absent, excused, counted: present + late + absent, percent: computeAttendancePercent(statuses) };
}

/** "90" for 90, "87.5" for 87.5. */
function percentText(percent: number): string {
  return String(Math.round(percent * 10) / 10);
}

/** "18 of 20 class days (90%)"; null when no class day counts yet. Printed on certificates of attendance. */
export function attendanceSentence(summary: AttendanceSummary): string | null {
  if (!summary.counted || summary.percent === null) return null;
  return `${summary.attended} of ${summary.counted} class day${summary.counted === 1 ? "" : "s"} (${percentText(summary.percent)}%)`;
}

export type CertificateRefusal = "not_attending" | "not_finished" | "no_days" | "below_minimum";

export const CERTIFICATE_REFUSAL_MESSAGES: Record<CertificateRefusal, string> = {
  not_attending: "Only confirmed trainees who stayed in the batch get a certificate of attendance.",
  not_finished: "Certificates of attendance are made when the trainee or the batch has completed.",
  no_days: "No class day has been marked for this trainee yet.",
  below_minimum: "Attendance is below the lowest percentage set in Settings.",
};

export type CertificateCheck = { ok: true } | { ok: false; reason: CertificateRefusal; message: string };

/**
 * May the batch page offer a certificate of attendance? The trainee stayed (confirmed / in progress / completed),
 * the enrolment or the batch has completed, at least one class day counts, and attendance reaches the office's own
 * minimum (0 = none; the certificate always prints the real figure).
 */
export function attendanceCertificateCheck(input: { enrolmentStatus: EnrolmentStatus; batchStatus: BatchStatus; summary: AttendanceSummary; minPercent: number }): CertificateCheck {
  const refuse = (reason: CertificateRefusal): CertificateCheck => ({ ok: false, reason, message: CERTIFICATE_REFUSAL_MESSAGES[reason] });
  if (!(REGISTER_STATUSES as readonly string[]).includes(input.enrolmentStatus)) return refuse("not_attending");
  if (input.enrolmentStatus !== "completed" && input.batchStatus !== "completed") return refuse("not_finished");
  if (!input.summary.counted || input.summary.percent === null) return refuse("no_days");
  if (input.summary.percent < input.minPercent) return refuse("below_minimum");
  return { ok: true };
}

/** The min-percent setting as a whole number from 0 to 100 (anything else falls back to 0, no minimum). */
export function clampMinPercent(value: unknown): number {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n)));
}

/**
 * The enrolment result a recorded trade test implies, or null to leave it alone. Only for Venkat Sai assessed
 * courses without course assessments (otherwise computeBatchResults decides); a pass never gets overwritten, a
 * retest decides nothing, and a later pass can lift an earlier fail.
 */
export function enrolmentResultFromTradeTest(input: {
  result: Exclude<SkillAssessmentResult, "pending">;
  certificationType: CourseCertificationType;
  hasCourseAssessments: boolean;
  currentResultStatus: EnrolmentResultStatus;
}): "passed" | "failed" | null {
  if (input.certificationType !== "venkat_sai_assessment" || input.hasCourseAssessments) return null;
  if (input.result === "retest" || input.currentResultStatus === "passed" || input.currentResultStatus === "not_applicable") return null;
  if (input.result === "pass") return "passed";
  return input.currentResultStatus === "pending" ? "failed" : null;
}

/**
 * Had the trainee joined the batch by this date (YYYY-MM-DD in the batch's time zone)? Joining is when their place
 * was confirmed; without that date they count from the batch's start.
 */
export function joinedBy(confirmedAt: Date | null, date: string, timeZone: string | null): boolean {
  return !confirmedAt || todayInZone(timeZone, confirmedAt) <= date;
}

/**
 * Why one day's register cannot be saved, or null. Every trainee who had joined by that date is marked (an unmarked
 * trainee would drop out of their own attendance figure and inflate it), and nobody is marked for a day before they
 * joined. Ids that are not trainees of the batch at all are left to recordAttendanceInTx.
 */
export function dayRegisterProblem(input: { learners: readonly { enrolmentId: string; confirmedAt: Date | null }[]; marked: readonly string[]; date: string; timeZone: string | null }): string | null {
  const marked = new Set(input.marked);
  const due = input.learners.filter((l) => joinedBy(l.confirmedAt, input.date, input.timeZone));
  const dueIds = new Set(due.map((l) => l.enrolmentId));
  if (input.learners.some((l) => marked.has(l.enrolmentId) && !dueIds.has(l.enrolmentId))) return "Some trainees had not joined the batch on this date. Refresh the page and try again.";
  const missing = due.filter((l) => !marked.has(l.enrolmentId)).length;
  if (missing) return `Mark every trainee before saving (${missing} not marked). If someone joined the batch meanwhile, refresh the page.`;
  return null;
}

/** enrolmentId → status of one day's records. */
export function dayRegisterMarks(records: readonly { enrolmentId: string; status: AttendanceStatus }[]): Record<string, AttendanceStatus> {
  return Object.fromEntries(records.map((r) => [r.enrolmentId, r.status]));
}

export type LatestTradeTest = { id: string; status: SkillAssessmentStatus; result: SkillAssessmentResult; retestAvailableFrom: string | null } | null;

export type TradeTestPlan = { action: "schedule" } | { action: "retest"; retestOfAssessmentId: string } | { action: "skip"; reason: "scheduled" | "passed" | "awaiting_result" };

/**
 * What scheduling the batch's final trade test means for one trainee, from their latest attempt: nothing yet (or a
 * cancelled / missed one) → a first test; a completed fail or retest → a retest chained to it; a test still
 * scheduled or already passed → skipped.
 */
export function tradeTestPlan(latest: LatestTradeTest): TradeTestPlan {
  if (!latest || latest.status === "cancelled" || latest.status === "no_show") return { action: "schedule" };
  if (latest.status === "scheduled") return { action: "skip", reason: "scheduled" };
  if (latest.result === "pass") return { action: "skip", reason: "passed" };
  if (latest.result === "fail" || latest.result === "retest") return { action: "retest", retestOfAssessmentId: latest.id };
  return { action: "skip", reason: "awaiting_result" };
}

export const TRADE_TEST_SKIP_LABELS: Record<Extract<TradeTestPlan, { action: "skip" }>["reason"], string> = {
  scheduled: "already has a trade test scheduled",
  passed: "already passed the trade test",
  awaiting_result: "has a trade test waiting for its result",
};
