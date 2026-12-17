import type { TaskHandlers } from "@/server/tasks/types";

/**
 * Background task handlers owned by the training module.
 * Task type names must be prefixed with "training." (see src/server/tasks/schedule.ts for recurring ones).
 *
 * training.batch_reminders (daily):
 *  - open / full batches whose start date has arrived → in_progress (confirmed learners too)
 *  - confirmed learners of batches starting within 3 days → training.batch_starting
 *  - skill assessments and course assessments within the next 48 hours → assessment.reminder
 *  - active certificates past their printed expiry date → expired
 *  - (switch training.batch_attendance) Venkat Sai batches whose class day yesterday has no attendance saved →
 *    one training.attendance_missing digest to staff with training.manage (batch codes and titles only)
 * Reminders are de-duplicated per learner and date (notification dedupe keys).
 * Switch training.batch_reminders off (Settings, Modules): no reminders to learners; starting batches, expiring
 * certificates and the attendance digest (its own switch, training.batch_attendance) still run, so the task itself
 * has no task-level switch.
 */
export type BatchReminderSummary = { batchesStarted: number; batchReminders: number; assessmentReminders: number; certificatesExpired: number; attendanceGaps: number };

export async function runBatchReminders(now: Date = new Date()): Promise<BatchReminderSummary> {
  const { and, eq, gt, gte, inArray, isNull, lte } = await import("drizzle-orm");
  const { db } = await import("@/db");
  const { batches, courseAssessments, courses, enrolments } = await import("@/db/schema");
  const { notify } = await import("@/modules/notifications");
  const { startDueBatches } = await import("./batches");
  const { candidateIdentities } = await import("./candidate");
  const { expireLapsedCertificates } = await import("./certificates");
  const { SKILL_ASSESSMENT_TYPE_LABELS } = await import("./constants");
  const { addDays, toIsoDate } = await import("./rules");
  const { listUpcomingSkillAssessments } = await import("./skill-assessments");

  const today = toIsoDate(now);
  const summary: BatchReminderSummary = { batchesStarted: 0, batchReminders: 0, assessmentReminders: 0, certificatesExpired: 0, attendanceGaps: 0 };

  summary.batchesStarted = await startDueBatches(now);
  const { isFeatureEnabled } = await import("@/modules/settings");
  if (!(await isFeatureEnabled("training.batch_reminders"))) {
    summary.certificatesExpired = await expireLapsedCertificates(now);
    summary.attendanceGaps = await notifyAttendanceGaps(now);
    return summary;
  }

  // Batches starting within the next 3 days.
  const starting = await db
    .select({ enrolment: enrolments, batch: batches, courseTitle: courses.title })
    .from(enrolments)
    .innerJoin(batches, eq(batches.id, enrolments.batchId))
    .innerJoin(courses, eq(courses.id, batches.courseId))
    .where(and(eq(enrolments.status, "confirmed"), inArray(batches.status, ["planned", "open", "full"]), gt(batches.startsOn, today), lte(batches.startsOn, addDays(today, 3))));
  const startingIdentities = await candidateIdentities(starting.map((s) => s.enrolment.candidateId));
  for (const { enrolment, batch, courseTitle } of starting) {
    const who = startingIdentities.get(enrolment.candidateId);
    if (!who) continue;
    await notify({
      event: "training.batch_starting",
      recipients: [{ userId: who.userId }],
      data: { courseTitle, batchTitle: batch.title, batchCode: batch.code, startsOn: batch.startsOn, schedule: batch.schedule, venue: batch.venue, mode: batch.mode },
      link: "/talent/training",
      dedupeKey: `batch-starting:${batch.id}:${enrolment.id}:${batch.startsOn}`,
    });
    summary.batchReminders += 1;
  }

  // Assessments in the next 48 hours.
  const horizon = new Date(now.getTime() + 48 * 3_600_000);
  const skillTests = await listUpcomingSkillAssessments(now, horizon);
  const skillIdentities = await candidateIdentities(skillTests.map((a) => a.candidateId));
  for (const a of skillTests) {
    const who = skillIdentities.get(a.candidateId);
    if (!who) continue;
    await notify({
      event: "assessment.reminder",
      recipients: [{ userId: who.userId }],
      data: { kind: "skill_assessment", code: a.code, title: `${a.trade} — ${SKILL_ASSESSMENT_TYPE_LABELS[a.assessmentType]}`, scheduledAt: a.scheduledAt.toISOString(), location: a.location },
      link: "/talent/assessments",
      dedupeKey: `skill-assessment-reminder:${a.id}:${a.scheduledAt.toISOString()}`,
    });
    summary.assessmentReminders += 1;
  }

  const courseTests = await db
    .select({ assessment: courseAssessments, enrolment: enrolments, batch: batches })
    .from(courseAssessments)
    .innerJoin(batches, eq(batches.id, courseAssessments.batchId))
    .innerJoin(enrolments, eq(enrolments.batchId, batches.id))
    .where(
      and(
        gte(courseAssessments.scheduledAt, now),
        lte(courseAssessments.scheduledAt, horizon),
        isNull(courseAssessments.resultsPublishedAt),
        inArray(enrolments.status, ["confirmed", "in_progress"]),
        inArray(batches.status, ["open", "full", "in_progress"]),
      ),
    );
  const courseIdentities = await candidateIdentities(courseTests.map((c) => c.enrolment.candidateId));
  for (const { assessment, enrolment, batch } of courseTests) {
    const who = courseIdentities.get(enrolment.candidateId);
    if (!who || !assessment.scheduledAt) continue;
    await notify({
      event: "assessment.reminder",
      recipients: [{ userId: who.userId }],
      data: { kind: "course_assessment", title: assessment.title, batchTitle: batch.title, batchCode: batch.code, scheduledAt: assessment.scheduledAt.toISOString() },
      link: "/talent/training",
      dedupeKey: `course-assessment-reminder:${assessment.id}:${enrolment.id}:${assessment.scheduledAt.toISOString()}`,
    });
    summary.assessmentReminders += 1;
  }

  summary.certificatesExpired = await expireLapsedCertificates(now);
  summary.attendanceGaps = await notifyAttendanceGaps(now);
  return summary;
}

/**
 * One staff digest per day of the Venkat Sai batches whose class day yesterday has no attendance saved (switch
 * training.batch_attendance). Idempotent: the dedupe key carries the date. Returns the number of batches listed.
 */
async function notifyAttendanceGaps(now: Date): Promise<number> {
  const { isFeatureEnabled } = await import("@/modules/settings");
  if (!(await isFeatureEnabled("training.batch_attendance"))) return 0;
  const { notifyStaff } = await import("@/modules/notifications");
  const { listAttendanceGaps } = await import("./batch-days");
  const gaps = await listAttendanceGaps(now);
  const byDate = new Map<string, typeof gaps>();
  for (const g of gaps) byDate.set(g.date, [...(byDate.get(g.date) ?? []), g]);
  for (const [date, list] of byDate) {
    await notifyStaff({
      event: "training.attendance_missing",
      permission: "training.manage",
      data: {
        date: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`)),
        count: list.length,
        items: list.map((g) => `- ${g.code} ${g.title}`).join("\n"),
      },
      link: "/admin/training/attendance",
      dedupeKey: `training.attendance_missing:${date}`,
    });
  }
  return gaps.length;
}

export const tasks: TaskHandlers = {
  "training.batch_reminders": async (_payload, ctx) => {
    const summary = await runBatchReminders(new Date());
    ctx.log("training.batch_reminders finished", summary);
  },
};
