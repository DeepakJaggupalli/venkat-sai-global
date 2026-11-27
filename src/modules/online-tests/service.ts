import "server-only";

import { and, asc, count, desc, eq, inArray, isNull, max, sql } from "drizzle-orm";

import { db } from "@/db";
import { batches, candidateProfiles, courses, enrolments, onlineTestAttempts, onlineTestQuestions, onlineTests, users } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { ensureAutoDocumentsQuietly } from "@/modules/documents/service";
import { staffCan, type StaffContext } from "@/modules/identity/authz";

import { parseQuestions } from "./parse";

/**
 * Online multiple-choice tests for Venkat Sai courses (staff with training.manage write them; learners enrolled in a
 * batch of the course take them in the People Portal). Marking is automatic; a pass completes the enrolment with the
 * score, which makes the course certificate for approval. The correct answers are never sent to the browser.
 */

export type OnlineTestRow = typeof onlineTests.$inferSelect;
export type QuestionRow = typeof onlineTestQuestions.$inferSelect;
export type AttemptRow = typeof onlineTestAttempts.$inferSelect;

const PERMISSION = "training.manage" as const;
const TAKING = ["confirmed", "in_progress"] as const;

function staffOnly(ctx: StaffContext): void {
  if (!staffCan(ctx, PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

export async function venkatSaiCourseOptions(ctx: StaffContext): Promise<{ value: string; label: string }[]> {
  staffOnly(ctx);
  const rows = await db.select({ id: courses.id, title: courses.title }).from(courses).where(and(isNull(courses.organizationId), isNull(courses.deletedAt))).orderBy(asc(courses.title));
  return rows.map((r) => ({ value: r.id, label: r.title }));
}

export async function listTests(ctx: StaffContext): Promise<(OnlineTestRow & { courseTitle: string; questions: number; attempts: number; passes: number })[]> {
  staffOnly(ctx);
  const rows = await db
    .select({
      t: onlineTests,
      courseTitle: courses.title,
      questions: sql<number>`(select count(*)::int from online_test_questions q where q.test_id = ${onlineTests.id})`,
      attempts: sql<number>`(select count(*)::int from online_test_attempts a where a.test_id = ${onlineTests.id})`,
      passes: sql<number>`(select count(*)::int from online_test_attempts a where a.test_id = ${onlineTests.id} and a.passed)`,
    })
    .from(onlineTests)
    .innerJoin(courses, eq(courses.id, onlineTests.courseId))
    .orderBy(desc(onlineTests.updatedAt));
  return rows.map((r) => ({ ...r.t, courseTitle: r.courseTitle, questions: r.questions, attempts: r.attempts, passes: r.passes }));
}

export type TestSettings = { title: string; instructions?: string; passPercent: number; maxAttempts: number; completesCourse: boolean };

export async function createTest(ctx: StaffContext, courseId: string, input: TestSettings): Promise<OnlineTestRow> {
  staffOnly(ctx);
  const [course] = await db.select({ id: courses.id, organizationId: courses.organizationId }).from(courses).where(and(eq(courses.id, courseId), isNull(courses.deletedAt))).limit(1);
  if (!course) throw new ActionError("Course not found.", { fieldErrors: { courseId: ["Choose a course"] } });
  if (course.organizationId) throw new ActionError("Online tests are for Venkat Sai courses.", { fieldErrors: { courseId: ["Choose a Venkat Sai course"] } });
  const [row] = await db
    .insert(onlineTests)
    .values({ courseId, title: input.title, instructions: input.instructions || null, passPercent: input.passPercent, maxAttempts: input.maxAttempts, completesCourse: input.completesCourse, createdByUserId: ctx.user.id })
    .returning();
  await audit({ action: "online_test.created", entityType: "online_test", entityId: row!.id, actorUserId: ctx.user.id });
  return row!;
}

export async function updateTestSettings(ctx: StaffContext, testId: string, input: TestSettings): Promise<void> {
  staffOnly(ctx);
  await db
    .update(onlineTests)
    .set({ title: input.title, instructions: input.instructions || null, passPercent: input.passPercent, maxAttempts: input.maxAttempts, completesCourse: input.completesCourse, updatedAt: new Date() })
    .where(eq(onlineTests.id, testId));
}

export async function getTestForStaff(ctx: StaffContext, testId: string): Promise<{ test: OnlineTestRow; courseTitle: string; questions: QuestionRow[]; attempts: (AttemptRow & { name: string })[] } | null> {
  staffOnly(ctx);
  const [r] = await db.select({ t: onlineTests, courseTitle: courses.title }).from(onlineTests).innerJoin(courses, eq(courses.id, onlineTests.courseId)).where(eq(onlineTests.id, testId)).limit(1);
  if (!r) return null;
  const [questions, attempts] = await Promise.all([
    db.select().from(onlineTestQuestions).where(eq(onlineTestQuestions.testId, testId)).orderBy(asc(onlineTestQuestions.position), asc(onlineTestQuestions.createdAt)),
    db
      .select({ a: onlineTestAttempts, name: sql<string>`coalesce(nullif(trim(${candidateProfiles.legalName}), ''), ${users.displayName})` })
      .from(onlineTestAttempts)
      .innerJoin(candidateProfiles, eq(candidateProfiles.id, onlineTestAttempts.candidateId))
      .innerJoin(users, eq(users.id, candidateProfiles.userId))
      .where(eq(onlineTestAttempts.testId, testId))
      .orderBy(desc(onlineTestAttempts.submittedAt))
      .limit(200),
  ]);
  return { test: r.t, courseTitle: r.courseTitle, questions, attempts: attempts.map((x) => ({ ...x.a, name: x.name })) };
}

/** Add questions pasted in the simple format (see parse.ts). Returns how many were added and any lines that were not understood. */
export async function addQuestions(ctx: StaffContext, testId: string, text: string): Promise<{ added: number; errors: string[] }> {
  staffOnly(ctx);
  const { questions, errors } = parseQuestions(text);
  if (!questions.length) throw new ActionError(errors[0] ?? "No questions found.", { fieldErrors: { questions: [errors[0] ?? "No questions found"] } });
  const [{ last }] = await db.select({ last: max(onlineTestQuestions.position) }).from(onlineTestQuestions).where(eq(onlineTestQuestions.testId, testId));
  const start = (last ?? -1) + 1;
  await db.insert(onlineTestQuestions).values(questions.map((q, i) => ({ testId, position: start + i, question: q.question, options: q.options, correctIndex: q.correctIndex })));
  await db.update(onlineTests).set({ updatedAt: new Date() }).where(eq(onlineTests.id, testId));
  return { added: questions.length, errors };
}

export async function deleteQuestion(ctx: StaffContext, questionId: string): Promise<void> {
  staffOnly(ctx);
  await db.delete(onlineTestQuestions).where(eq(onlineTestQuestions.id, questionId));
}

export async function setTestStatus(ctx: StaffContext, testId: string, status: OnlineTestRow["status"]): Promise<void> {
  staffOnly(ctx);
  if (status === "published") {
    const [{ n }] = await db.select({ n: count() }).from(onlineTestQuestions).where(eq(onlineTestQuestions.testId, testId));
    if (!n) throw new ActionError("Add at least one question before publishing.", { code: "invalid_state" });
  }
  await db.update(onlineTests).set({ status, updatedAt: new Date() }).where(eq(onlineTests.id, testId));
  await audit({ action: `online_test.${status}`, entityType: "online_test", entityId: testId, actorUserId: ctx.user.id });
}

// ---------------------------------------------------------------------------
// People Portal
// ---------------------------------------------------------------------------

export type CandidateTestItem = { id: string; title: string; courseTitle: string; questions: number; passPercent: number; attemptsUsed: number; maxAttempts: number; bestScore: number | null; passed: boolean; canTake: boolean };

/** Published tests for courses the learner is enrolled in (Venkat Sai courses). */
export async function listTestsForCandidate(candidateId: string): Promise<CandidateTestItem[]> {
  const own = await db
    .select({ courseId: batches.courseId, status: enrolments.status })
    .from(enrolments)
    .innerJoin(batches, eq(batches.id, enrolments.batchId))
    .where(and(eq(enrolments.candidateId, candidateId), inArray(enrolments.status, ["confirmed", "in_progress", "completed"])));
  if (!own.length) return [];
  const courseIds = [...new Set(own.map((o) => o.courseId))];
  const tests = await db
    .select({ t: onlineTests, courseTitle: courses.title, questions: sql<number>`(select count(*)::int from online_test_questions q where q.test_id = ${onlineTests.id})` })
    .from(onlineTests)
    .innerJoin(courses, eq(courses.id, onlineTests.courseId))
    .where(and(inArray(onlineTests.courseId, courseIds), eq(onlineTests.status, "published")));
  if (!tests.length) return [];
  const attempts = await db.select().from(onlineTestAttempts).where(and(eq(onlineTestAttempts.candidateId, candidateId), inArray(onlineTestAttempts.testId, tests.map((t) => t.t.id))));
  return tests.map(({ t, courseTitle, questions }) => {
    const mine = attempts.filter((a) => a.testId === t.id);
    const passed = mine.some((a) => a.passed);
    const enrolled = own.some((o) => o.courseId === t.courseId && (TAKING as readonly string[]).includes(o.status));
    return {
      id: t.id,
      title: t.title,
      courseTitle,
      questions,
      passPercent: t.passPercent,
      attemptsUsed: mine.length,
      maxAttempts: t.maxAttempts,
      bestScore: mine.length ? Math.max(...mine.map((a) => Number(a.scorePercent))) : null,
      passed,
      canTake: enrolled && !passed && mine.length < t.maxAttempts && questions > 0,
    };
  });
}

export type TakeView = { test: Pick<OnlineTestRow, "id" | "title" | "instructions" | "passPercent" | "maxAttempts">; courseTitle: string; questions: { id: string; question: string; options: string[] }[]; item: CandidateTestItem };

export async function getTestToTake(candidateId: string, testId: string): Promise<TakeView | null> {
  const item = (await listTestsForCandidate(candidateId)).find((t) => t.id === testId);
  if (!item) return null;
  const [t] = await db.select().from(onlineTests).where(eq(onlineTests.id, testId)).limit(1);
  if (!t) return null;
  const questions = await db.select({ id: onlineTestQuestions.id, question: onlineTestQuestions.question, options: onlineTestQuestions.options }).from(onlineTestQuestions).where(eq(onlineTestQuestions.testId, testId)).orderBy(asc(onlineTestQuestions.position), asc(onlineTestQuestions.createdAt));
  return { test: { id: t.id, title: t.title, instructions: t.instructions, passPercent: t.passPercent, maxAttempts: t.maxAttempts }, courseTitle: item.courseTitle, questions, item };
}

export type AttemptResult = { correct: number; total: number; scorePercent: number; passed: boolean; attemptsLeft: number; courseCompleted: boolean };

/** Mark the answers, save the attempt and, on a pass, complete the enrolment (certificate follows for approval). */
export async function submitAttempt(candidate: { userId: string; candidateId: string }, testId: string, answers: Record<string, number>, now: Date = new Date()): Promise<AttemptResult> {
  const view = await getTestToTake(candidate.candidateId, testId);
  if (!view || !view.item.canTake) throw new ActionError("You cannot take this test now.", { code: "invalid_state" });
  const [t] = await db.select().from(onlineTests).where(eq(onlineTests.id, testId)).limit(1);
  const key = await db.select({ id: onlineTestQuestions.id, correctIndex: onlineTestQuestions.correctIndex }).from(onlineTestQuestions).where(eq(onlineTestQuestions.testId, testId));
  const unanswered = key.filter((q) => answers[q.id] === undefined).length;
  if (unanswered) throw new ActionError(`Answer every question (${unanswered} left).`, { code: "validation" });
  const correct = key.filter((q) => answers[q.id] === q.correctIndex).length;
  const total = key.length;
  const scorePercent = Math.round((correct / total) * 10_000) / 100;
  const passed = scorePercent >= t!.passPercent;
  const attemptNumber = view.item.attemptsUsed + 1;

  const result = await db.transaction(async (tx) => {
    const [enrolment] = await tx
      .select({ id: enrolments.id, status: enrolments.status })
      .from(enrolments)
      .innerJoin(batches, eq(batches.id, enrolments.batchId))
      .where(and(eq(enrolments.candidateId, candidate.candidateId), eq(batches.courseId, t!.courseId), inArray(enrolments.status, [...TAKING])))
      .orderBy(desc(enrolments.appliedAt))
      .limit(1);
    await tx.insert(onlineTestAttempts).values({
      testId,
      candidateId: candidate.candidateId,
      enrolmentId: enrolment?.id ?? null,
      attemptNumber,
      answers: Object.fromEntries(key.map((q) => [q.id, answers[q.id]!])),
      correct,
      total,
      scorePercent,
      passed,
      submittedAt: now,
    });
    let courseCompleted = false;
    if (passed && t!.completesCourse && enrolment) {
      await tx.update(enrolments).set({ status: "completed", completedAt: now, resultStatus: "passed", finalScore: scorePercent, updatedAt: now }).where(eq(enrolments.id, enrolment.id));
      courseCompleted = true;
    }
    await audit({ action: "online_test.attempted", entityType: "online_test", entityId: testId, actorUserId: candidate.userId, metadata: { attemptNumber, scorePercent, passed, courseCompleted }, tx });
    return { courseCompleted };
  });
  if (result.courseCompleted) await ensureAutoDocumentsQuietly({ candidateId: candidate.candidateId });
  return { correct, total, scorePercent, passed, attemptsLeft: Math.max(0, t!.maxAttempts - attemptNumber), courseCompleted: result.courseCompleted };
}
