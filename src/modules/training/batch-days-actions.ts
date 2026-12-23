"use server";

import { revalidatePath } from "next/cache";

import { ActionError, createFormAction, ok } from "@/lib/actions";
import { env } from "@/lib/env";
import { requireStaff, type StaffContext } from "@/modules/identity/authz";
import { isValidTimeZone, zonedLocalToUtc } from "@/modules/recruitment/timezone";
import { assertFeature } from "@/modules/settings/feature-gate";

import { makeAttendanceCertificates } from "./attendance-certificates";
import { recordDayAttendance, saveBatchTimetable } from "./batch-days";
import { attendanceCertificatesSchema, batchTimetableSchema, batchTradeTestResultsSchema, batchTradeTestScheduleSchema, dayAttendanceSchema, enrolLearnersSchema } from "./batch-days-schemas";
import { enrolCandidatesByStaff } from "./batch-learners";
import { recordBatchTradeTestResults, scheduleBatchTradeTests } from "./batch-trade-tests";

/**
 * Server Actions for training batches and attendance (Command Centre). Thin: staff permission → switch → zod →
 * service (which re-checks the batch and every id) → revalidate → message.
 */

const FEATURE = "training.batch_attendance" as const;
/** Every action here is used only from /admin/training/batches pages: refused while the Training area is off. */
const AREA = "admin.training" as const;

function revalidateBatch(batchId: string): void {
  revalidatePath(`/admin/training/batches/${batchId}`, "layout");
  revalidatePath("/admin/training/attendance");
}

/** "a, b and 2 more: reason" lines for the toast, kept short. */
function problems(list: readonly { name: string; reason: string }[]): string {
  if (!list.length) return "";
  const shown = list.slice(0, 3).map((p) => `${p.name}: ${p.reason}`);
  return ` ${shown.join(" ")}${list.length > 3 ? ` And ${list.length - 3} more.` : ""}`;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export const saveBatchTimetableAction = createFormAction(batchTimetableSchema, async (input) => {
  const staff = await requireStaff("training.manage");
  await assertFeature(AREA, FEATURE);
  await saveBatchTimetable(staff, input);
  revalidateBatch(input.batchId);
  return ok(undefined, "Trade and timetable saved.");
});

export const recordDayAttendanceAction = createFormAction(dayAttendanceSchema, async (input) => {
  const staff = await requireStaff("training.manage");
  await assertFeature(AREA, FEATURE);
  const { saved } = await recordDayAttendance(staff, input);
  revalidateBatch(input.batchId);
  return ok({ saved }, `Attendance saved for ${plural(saved, "trainee", "trainees")}.`);
});

export const enrolLearnersAction = createFormAction(enrolLearnersSchema, async (input) => {
  const staff = await requireStaff("training.manage");
  await assertFeature(AREA, FEATURE);
  const { enrolled, failed } = await enrolCandidatesByStaff(staff, input.batchId, input.candidateIds);
  revalidateBatch(input.batchId);
  if (!enrolled) throw new ActionError(`Nobody was enrolled.${problems(failed)}`);
  return ok({ enrolled, failed }, `${plural(enrolled, "person", "people")} enrolled and told by notification.${failed.length ? ` Not enrolled:${problems(failed)}` : ""}`);
});

function scheduledInstant(staff: StaffContext, local: string, zones: (string | undefined)[]): Date | null {
  const zone = [...zones, staff.user.timezone ?? undefined, env().DEFAULT_TIMEZONE].find((z): z is string => !!z && isValidTimeZone(z))!;
  try {
    const instant = zonedLocalToUtc(local.slice(0, 16), zone);
    return Number.isNaN(instant.getTime()) ? null : instant;
  } catch {
    return null;
  }
}

export const scheduleBatchTradeTestsAction = createFormAction(batchTradeTestScheduleSchema, async ({ scheduledAtLocal, timezone, browserTimeZone, ...input }) => {
  const staff = await requireStaff("recruitment.assessments");
  await assertFeature(AREA, FEATURE);
  const scheduledAt = scheduledInstant(staff, scheduledAtLocal, [timezone, browserTimeZone]);
  if (!scheduledAt) throw new ActionError("Enter a valid date and time.", { fieldErrors: { scheduledAtLocal: ["Enter a valid date and time"] } });
  const { scheduled, skipped, failed } = await scheduleBatchTradeTests(staff, { ...input, scheduledAt });
  revalidateBatch(input.batchId);
  revalidatePath("/admin/assessments");
  if (!scheduled) throw new ActionError(`No trade test was scheduled.${problems([...skipped, ...failed])}`);
  return ok(
    { scheduled },
    `${plural(scheduled, "trade test", "trade tests")} scheduled; trainees are told by notification.${skipped.length ? ` Skipped:${problems(skipped)}` : ""}${failed.length ? ` Not scheduled:${problems(failed)}` : ""}`,
  );
});

export const recordBatchTradeTestResultsAction = createFormAction(batchTradeTestResultsSchema, async (input) => {
  const staff = await requireStaff("recruitment.assessments");
  await assertFeature(AREA, FEATURE);
  const { saved, published, resultsUpdated, failed } = await recordBatchTradeTestResults(staff, input);
  revalidateBatch(input.batchId);
  revalidatePath("/admin/assessments");
  if (!saved && !published && !resultsUpdated) throw new ActionError(failed.length ? `Nothing was saved.${problems(failed)}` : "Choose a result for at least one trainee, or tick Publish.");
  const updated = resultsUpdated ? ` ${plural(resultsUpdated, "course result", "course results")} updated.` : "";
  return ok({ saved, published, resultsUpdated }, `${plural(saved, "result", "results")} saved, ${published} published.${updated}${failed.length ? ` Not saved:${problems(failed)}` : ""}`);
});

export const makeAttendanceCertificatesAction = createFormAction(attendanceCertificatesSchema, async (input) => {
  const staff = await requireStaff("training.certificates");
  await assertFeature(AREA, FEATURE, "documents.enabled");
  const { made, skipped, notEligible, approved } = await makeAttendanceCertificates(staff, input);
  revalidateBatch(input.batchId);
  revalidatePath("/admin/documents");
  if (!made) throw new ActionError(`No new certificate was made.${skipped ? ` ${plural(skipped, "trainee already has one", "trainees already have one")}.` : ""}${problems(notEligible)}`);
  return ok(
    { made, approved },
    `${plural(made, "certificate of attendance", "certificates of attendance")} made${approved ? `, ${approved} approved` : ", waiting for approval"}.${skipped ? ` ${skipped} already had one.` : ""}${notEligible.length ? ` Not made:${problems(notEligible)}` : ""}`,
  );
});
