import "server-only";

import { and, count, desc, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { assessmentCentres, courseAssessments, skillAssessments } from "@/db/schema";
import type { EnrolmentStatus, SkillAssessmentResult, SkillAssessmentStatus } from "@/db/schema/training";
import { ActionError } from "@/lib/actions";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { forbiddenError, validationError } from "@/modules/organizations/errors";

import { assertStaffPermission, loadBatchForActor, type BatchRow, type CourseRow } from "./access";
import { listRegisterLearners } from "./batch-days";
import { enrolmentResultFromTradeTest, TRADE_TEST_SKIP_LABELS, tradeTestPlan, type TradeTestPlan } from "./batch-days-rules";
import type { BatchTradeTestResultsInput, BatchTradeTestScheduleInput } from "./batch-days-schemas";
import { setEnrolmentResult } from "./grading";
import { publishSkillAssessmentResult, recordSkillAssessmentResult, scheduleSkillAssessment } from "./skill-assessments";

/**
 * The final Venkat Sai trade test of a batch: ordinary skill_assessments rows linked to each trainee's enrolment
 * (assessmentType trade_test), scheduled for many trainees at once and recorded in one grid. Thin loops over
 * skill-assessments.ts, which re-checks recruitment.assessments, notifies trainees, verifies skills on a pass and
 * publishes results; documents.auto_create then makes the trade test certificate for published passes. These are
 * Venkat Sai assessments, never accredited certifications, and trainees never pay for a job-related trade test.
 */

const ASSESS = "recruitment.assessments" as const;
const READ_RULE = { member: "institution.assessments.manage", staff: ["training.view", "training.manage", ASSESS] } as const;
const WRITE_RULE = { member: "institution.assessments.manage", staff: ASSESS } as const;

export type BatchTradeTest = {
  id: string;
  code: string;
  status: SkillAssessmentStatus;
  result: SkillAssessmentResult;
  score: number | null;
  maxScore: number | null;
  scheduledAt: Date;
  resultPublishedAt: Date | null;
  attemptNumber: number;
  centreName: string | null;
  location: string | null;
  retestAvailableFrom: string | null;
};

export type BatchTradeTestRow = {
  enrolmentId: string;
  candidateId: string;
  name: string;
  enrolmentStatus: EnrolmentStatus;
  test: BatchTradeTest | null;
  plan: TradeTestPlan;
  /**
   * The course result a published trade test implies but that is not applied yet (e.g. the result was published by
   * someone without training.manage); saving the grid as a training manager applies it. Null when nothing is due.
   */
  courseResultDue: "passed" | "failed" | null;
};

async function countCourseAssessments(batchId: string): Promise<number> {
  const [{ value } = { value: 0 }] = await db.select({ value: count() }).from(courseAssessments).where(eq(courseAssessments.batchId, batchId));
  return value;
}

/** Latest non-cancelled trade test per enrolment (highest attempt). */
async function latestTradeTests(enrolmentIds: readonly string[]): Promise<Map<string, BatchTradeTest & { enrolmentId: string; candidateId: string }>> {
  if (!enrolmentIds.length) return new Map();
  const rows = await db
    .select({ a: skillAssessments, centreName: assessmentCentres.name })
    .from(skillAssessments)
    .leftJoin(assessmentCentres, eq(assessmentCentres.id, skillAssessments.assessmentCentreId))
    .where(and(inArray(skillAssessments.enrolmentId, [...enrolmentIds]), eq(skillAssessments.assessmentType, "trade_test")))
    .orderBy(desc(skillAssessments.attemptNumber), desc(skillAssessments.scheduledAt), desc(skillAssessments.createdAt));
  const out = new Map<string, BatchTradeTest & { enrolmentId: string; candidateId: string }>();
  for (const { a, centreName } of rows) {
    if (!a.enrolmentId || a.status === "cancelled" || out.has(a.enrolmentId)) continue;
    out.set(a.enrolmentId, {
      id: a.id,
      code: a.code,
      status: a.status,
      result: a.result,
      score: a.score,
      maxScore: a.maxScore,
      scheduledAt: a.scheduledAt,
      resultPublishedAt: a.resultPublishedAt,
      attemptNumber: a.attemptNumber,
      centreName,
      location: a.location,
      retestAvailableFrom: a.retestAvailableFrom,
      enrolmentId: a.enrolmentId,
      candidateId: a.candidateId,
    });
  }
  return out;
}

/** Each trainee with their latest trade test (training.view, training.manage or recruitment.assessments). */
export async function listBatchTradeTests(staff: StaffContext, batchId: string): Promise<{ batch: BatchRow; course: CourseRow; rows: BatchTradeTestRow[] }> {
  const { batch, course } = await loadBatchForActor(staff, batchId, READ_RULE);
  const learners = await listRegisterLearners(batch.id);
  const [tests, courseAssessmentCount] = await Promise.all([latestTradeTests(learners.map((l) => l.enrolmentId)), countCourseAssessments(batch.id)]);
  return {
    batch,
    course,
    rows: learners.map((l) => {
      const test = tests.get(l.enrolmentId) ?? null;
      const courseResultDue =
        test && test.status === "completed" && test.result !== "pending" && test.resultPublishedAt
          ? enrolmentResultFromTradeTest({ result: test.result, certificationType: course.certificationType, hasCourseAssessments: courseAssessmentCount > 0, currentResultStatus: l.resultStatus })
          : null;
      return { enrolmentId: l.enrolmentId, candidateId: l.candidateId, name: l.name, enrolmentStatus: l.status, test, plan: tradeTestPlan(test), courseResultDue };
    }),
  };
}

export type ScheduleOutcome = { scheduled: number; skipped: { name: string; reason: string }[]; failed: { name: string; reason: string }[] };

/**
 * Schedule the batch's final trade test for the chosen trainees (recruitment.assessments, Venkat Sai batches). The
 * trade is the batch's trade (set it first). Trainees with a test still scheduled or already passed are skipped; a
 * trainee whose last attempt failed gets a retest chained to it. Each trainee is scheduled and notified on their own.
 */
export async function scheduleBatchTradeTests(staff: StaffContext, input: Omit<BatchTradeTestScheduleInput, "scheduledAtLocal" | "timezone" | "browserTimeZone"> & { scheduledAt: Date }): Promise<ScheduleOutcome> {
  assertStaffPermission(staff, ASSESS);
  const { batch } = await loadBatchForActor(staff, input.batchId, WRITE_RULE);
  if (batch.organizationId !== null) throw forbiddenError("Trade tests for institution batches are scheduled one by one on the Assessments page.");
  if (!batch.trade) throw validationError("Set the batch's trade first (Trade and timetable, on the Overview tab).", { enrolmentIds: ["Set the batch's trade first"] });
  if (batch.status === "cancelled") throw validationError("This batch was cancelled.");
  const learners = new Map((await listRegisterLearners(batch.id)).map((l) => [l.enrolmentId, l]));
  // Ids from the form are never trusted: every one must be a trainee of this batch.
  if (input.enrolmentIds.some((id) => !learners.has(id))) throw validationError("Some trainees are not in this batch any more. Refresh the page and try again.");
  const tests = await latestTradeTests(input.enrolmentIds);
  const outcome: ScheduleOutcome = { scheduled: 0, skipped: [], failed: [] };
  for (const enrolmentId of input.enrolmentIds) {
    const learner = learners.get(enrolmentId)!;
    const plan = tradeTestPlan(tests.get(enrolmentId) ?? null);
    if (plan.action === "skip") {
      outcome.skipped.push({ name: learner.name, reason: TRADE_TEST_SKIP_LABELS[plan.reason] });
      continue;
    }
    try {
      await scheduleSkillAssessment(staff, {
        candidateId: learner.candidateId,
        enrolmentId,
        assessmentCentreId: input.assessmentCentreId,
        location: input.location,
        trade: batch.trade,
        assessmentType: "trade_test",
        process: input.process,
        position: input.position,
        standardReference: input.standardReference,
        materialDetails: input.materialDetails,
        evaluationMethods: [],
        scheduledAt: input.scheduledAt,
        assessorUserId: input.assessorUserId,
        assessorName: input.assessorName,
        maxScore: input.maxScore,
        retestOfAssessmentId: plan.action === "retest" ? plan.retestOfAssessmentId : undefined,
      });
      outcome.scheduled += 1;
    } catch (error) {
      if (!(error instanceof ActionError)) throw error;
      outcome.failed.push({ name: learner.name, reason: error.message });
    }
  }
  return outcome;
}

export type ResultsOutcome = { saved: number; published: number; resultsUpdated: number; failed: { name: string; reason: string }[] };

/**
 * Record the grid (recruitment.assessments). Every assessment must be a trade test linked to a trainee of this batch.
 * A scheduled test gets its result (a pass verifies the skill; no certificate here: documents.auto_create makes the
 * trade test certificate once a pass is published). A recorded test is only published from here: corrections,
 * evidence and retest dates stay on /admin/assessments/<id>. Once published, the trainee's enrolment result follows
 * the test for Venkat Sai assessed courses without course assessments (staff with training.manage). A published test
 * sent again with an empty result applies a course result still due (published earlier by someone without
 * training.manage).
 */
export async function recordBatchTradeTestResults(staff: StaffContext, input: BatchTradeTestResultsInput, now: Date = new Date()): Promise<ResultsOutcome> {
  assertStaffPermission(staff, ASSESS);
  const { batch, course } = await loadBatchForActor(staff, input.batchId, WRITE_RULE);
  if (batch.organizationId !== null) throw forbiddenError("Record results for institution batches one by one on the Assessments page.");
  const learners = new Map((await listRegisterLearners(batch.id)).map((l) => [l.enrolmentId, l]));
  const ids = input.results.map((r) => r.assessmentId);
  const tests = await db.select().from(skillAssessments).where(inArray(skillAssessments.id, ids));
  if (tests.length !== ids.length || tests.some((t) => t.assessmentType !== "trade_test" || !t.enrolmentId || !learners.has(t.enrolmentId))) {
    throw validationError("Some trade tests are not part of this batch. Refresh the page and try again.");
  }
  const byId = new Map(tests.map((t) => [t.id, t]));
  const courseAssessmentCount = await countCourseAssessments(batch.id);
  const canSetResult = staffCan(staff, "training.manage");
  const outcome: ResultsOutcome = { saved: 0, published: 0, resultsUpdated: 0, failed: [] };

  for (const row of input.results) {
    const test = byId.get(row.assessmentId)!;
    const learner = learners.get(test.enrolmentId!)!;
    try {
      let result: Exclude<SkillAssessmentResult, "pending"> | null = null;
      let published = test.resultPublishedAt !== null;
      if (row.result && test.status === "scheduled") {
        const recorded = await recordSkillAssessmentResult(
          staff,
          { assessmentId: test.id, result: row.result, score: row.score, maxScore: row.maxScore, evidenceFileIds: [], publish: input.publish, verifySkill: true, issueCertificate: false },
          now,
        );
        outcome.saved += 1;
        result = row.result;
        if (recorded.assessment.resultPublishedAt && !published) outcome.published += 1;
        published = recorded.assessment.resultPublishedAt !== null;
      } else if (test.status === "completed" && test.result !== "pending") {
        if (row.result && row.result !== test.result) throw new ActionError("This result is already recorded. Change it on the trade test's own page.");
        result = test.result;
        if (input.publish && !published) {
          await publishSkillAssessmentResult(staff, test.id);
          outcome.published += 1;
          published = true;
        }
      } else if (row.result) {
        throw new ActionError("This trade test was cancelled or missed. Schedule a new one first.");
      }
      // The enrolment result is shown to the trainee, so it follows the test only once the result is published.
      if (result && published && canSetResult) {
        const next = enrolmentResultFromTradeTest({ result, certificationType: course.certificationType, hasCourseAssessments: courseAssessmentCount > 0, currentResultStatus: learner.resultStatus });
        if (next) {
          await setEnrolmentResult(staff, test.enrolmentId!, { resultStatus: next });
          learner.resultStatus = next;
          outcome.resultsUpdated += 1;
        }
      }
    } catch (error) {
      if (!(error instanceof ActionError)) throw error;
      outcome.failed.push({ name: learner.name, reason: error.message });
    }
  }
  return outcome;
}
