import "server-only";

import { and, count, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";

import type { PlatformPermission } from "@/config/permissions";
import { db, type DbOrTx } from "@/db";
import { workerQuestions } from "@/db/schema";
import { WORKER_QUESTION_LOCALES, type WorkerQuestionLocale, type WorkerQuestionRow } from "@/db/schema/worker-questions";
import { ActionError } from "@/lib/actions";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { notify, notifyStaff } from "@/modules/notifications";
import { getSetting } from "@/modules/settings";

import { ASK_RATE_LIMIT, TOPIC_LABELS, WORKER_QUESTIONS_PATH, workerQuestionAdminHref } from "./constants";
import { clampKeepDays, clampMaxOpen, cleanText, purgeCutoffs, toTranslations } from "./rules";
import type { AskQuestionInput, PublishQuestionInput } from "./schemas";

/**
 * Moderated worker questions. Workers ask general questions in the People Portal; staff with support.manage answer
 * them privately (or decline), and staff with content.publish publish a rewritten copy (no personal details) on
 * /faqs/workers. Alerts, audit metadata and logs carry the topic and ids only, never the worker's words or name.
 */

// ---------------------------------------------------------------------------
// Worker
// ---------------------------------------------------------------------------

/** Ask a question (the caller passed requireConsentedCandidate and the switch). Returns the new id. */
export async function askQuestion(userId: string, input: AskQuestionInput, locale: string): Promise<{ id: string }> {
  const question = cleanText(input.question);
  if (!question) throw new ActionError("Write your question.", { code: "invalid", fieldErrors: { question: ["Write your question"] } });
  if (!(await rateLimit(`worker_questions:ask:${userId}`, ASK_RATE_LIMIT.limit, ASK_RATE_LIMIT.windowSeconds)).allowed) {
    throw new ActionError("You have asked several questions in a short time. Please try again later.", { code: "rate_limited" });
  }
  const maxOpen = clampMaxOpen(await getSetting("worker_questions.max_open"));
  const askedLocale: WorkerQuestionLocale = (WORKER_QUESTION_LOCALES as readonly string[]).includes(locale) ? (locale as WorkerQuestionLocale) : "en";

  return db.transaction(async (tx) => {
    // One worker's asks run one at a time, so two quick presses cannot pass the waiting limit together.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`worker_questions:${userId}`}, 0))`);
    const [waiting] = await tx
      .select({ n: count() })
      .from(workerQuestions)
      .where(and(eq(workerQuestions.askedByUserId, userId), eq(workerQuestions.status, "new")));
    if ((waiting?.n ?? 0) >= maxOpen) {
      throw new ActionError(`You already have ${maxOpen} questions waiting. You can ask again once we answer.`, { code: "max_open" });
    }
    const [row] = await tx.insert(workerQuestions).values({ askedByUserId: userId, askedLocale, topic: input.topic, question }).returning({ id: workerQuestions.id });
    await audit({ action: "worker_question.asked", entityType: "worker_question", entityId: row!.id, actorUserId: userId, actorType: "user", metadata: { topic: input.topic, locale: askedLocale }, tx });
    await notifyStaff(
      {
        event: "question.received",
        permission: "support.view",
        data: { topic: TOPIC_LABELS[input.topic] },
        link: workerQuestionAdminHref(row!.id),
        channels: ["in_app"],
        dedupeKey: `question-received:${row!.id}`,
      },
      { tx },
    );
    return { id: row!.id };
  });
}

/** Clear one row of a person: an unpublished row is deleted; a published one keeps only the staff-written copy. */
async function clearRow(tx: DbOrTx, row: Pick<WorkerQuestionRow, "id" | "publishedAt">): Promise<"deleted" | "cleared"> {
  if (!row.publishedAt) {
    await tx.delete(workerQuestions).where(eq(workerQuestions.id, row.id));
    return "deleted";
  }
  await tx.update(workerQuestions).set({ question: null, askedByUserId: null }).where(eq(workerQuestions.id, row.id));
  return "cleared";
}

/** "Remove" in the People Portal: the worker's own row only. */
export async function removeMyQuestion(userId: string, id: string): Promise<"deleted" | "cleared"> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: workerQuestions.id, publishedAt: workerQuestions.publishedAt })
      .from(workerQuestions)
      .where(and(eq(workerQuestions.id, id), eq(workerQuestions.askedByUserId, userId)))
      .limit(1)
      .for("update");
    if (!row) throw new ActionError("This question is no longer here.", { code: "not_found" });
    const result = await clearRow(tx, row);
    await audit({ action: "worker_question.removed", entityType: "worker_question", entityId: id, actorUserId: userId, actorType: "user", metadata: { result }, tx });
    return result;
  });
}

/** Erasure (Data rights): the same as Remove on every question of the person. Returns how many rows were touched. */
export async function clearQuestionsOfUser(userId: string, opts: { tx: DbOrTx }): Promise<number> {
  const rows = await opts.tx
    .select({ id: workerQuestions.id, publishedAt: workerQuestions.publishedAt })
    .from(workerQuestions)
    .where(eq(workerQuestions.askedByUserId, userId))
    .for("update");
  for (const row of rows) await clearRow(opts.tx, row);
  return rows.length;
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

function assertCan(ctx: StaffContext, permission: PlatformPermission): void {
  if (!staffCan(ctx, permission)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

async function lockQuestion(tx: DbOrTx, id: string): Promise<WorkerQuestionRow> {
  const [row] = await tx.select().from(workerQuestions).where(eq(workerQuestions.id, id)).limit(1).for("update");
  if (!row) throw new ActionError("This question no longer exists. The worker may have removed it.", { code: "not_found" });
  return row;
}

/** Save the private answer (support.manage). The first answer tells the worker; a correction later does not. */
export async function answerQuestion(ctx: StaffContext, id: string, answerText: string): Promise<{ first: boolean }> {
  assertCan(ctx, "support.manage");
  const answer = cleanText(answerText);
  if (!answer) throw new ActionError("Write the answer.", { fieldErrors: { answer: ["Write the answer"] } });
  return db.transaction(async (tx) => {
    const row = await lockQuestion(tx, id);
    const first = row.status !== "answered";
    const now = new Date();
    await tx.update(workerQuestions).set({ status: "answered", answer, answeredByUserId: ctx.user.id, answeredAt: now, updatedAt: now }).where(eq(workerQuestions.id, id));
    await audit({ action: "worker_question.answered", entityType: "worker_question", entityId: id, actorUserId: ctx.user.id, actorType: "staff", metadata: { topic: row.topic, first }, tx });
    if (first && row.askedByUserId) {
      await notify({ event: "question.answered", recipients: [{ userId: row.askedByUserId }], data: { topic: TOPIC_LABELS[row.topic] }, link: WORKER_QUESTIONS_PATH, dedupeKey: `question-answered:${id}` }, { tx });
    }
    return { first };
  });
}

/** Decline a waiting question (support.manage): the worker is pointed to Support. */
export async function declineQuestion(ctx: StaffContext, id: string): Promise<void> {
  assertCan(ctx, "support.manage");
  await db.transaction(async (tx) => {
    const row = await lockQuestion(tx, id);
    if (row.status !== "new") throw new ActionError("Only a question that is waiting can be declined.", { code: "invalid_state" });
    await tx.update(workerQuestions).set({ status: "declined", updatedAt: new Date() }).where(eq(workerQuestions.id, id));
    await audit({ action: "worker_question.declined", entityType: "worker_question", entityId: id, actorUserId: ctx.user.id, actorType: "staff", metadata: { topic: row.topic }, tx });
  });
}

/** Publish (or update) the staff-written public copy (content.publish). Only answered questions. */
export async function publishQuestion(ctx: StaffContext, input: PublishQuestionInput): Promise<void> {
  assertCan(ctx, "content.publish");
  const publicQuestion = cleanText(input.publicQuestion);
  const publicAnswer = cleanText(input.publicAnswer);
  if (!publicQuestion) throw new ActionError("Write the public question.", { fieldErrors: { publicQuestion: ["Write the public question"] } });
  if (!publicAnswer) throw new ActionError("Write the public answer.", { fieldErrors: { publicAnswer: ["Write the public answer"] } });
  const translations = toTranslations(input);
  await db.transaction(async (tx) => {
    const row = await lockQuestion(tx, input.id);
    if (row.status !== "answered") throw new ActionError("Answer the worker first. Only answered questions can go on the website.", { code: "invalid_state" });
    const now = new Date();
    await tx
      .update(workerQuestions)
      .set({ publicQuestion, publicAnswer, translations, publishedAt: row.publishedAt ?? now, publishedByUserId: ctx.user.id, updatedAt: now })
      .where(eq(workerQuestions.id, input.id));
    await audit({
      action: "worker_question.published",
      entityType: "worker_question",
      entityId: input.id,
      actorUserId: ctx.user.id,
      actorType: "staff",
      metadata: { topic: row.topic, languages: ["en", ...Object.keys(translations)], updated: row.publishedAt !== null },
      tx,
    });
  });
}

/** Take the copy off the website (content.publish). The copy is kept for publishing again. */
export async function unpublishQuestion(ctx: StaffContext, id: string): Promise<void> {
  assertCan(ctx, "content.publish");
  await db.transaction(async (tx) => {
    const row = await lockQuestion(tx, id);
    if (!row.publishedAt) return;
    await tx.update(workerQuestions).set({ publishedAt: null, updatedAt: new Date() }).where(eq(workerQuestions.id, id));
    await audit({ action: "worker_question.unpublished", entityType: "worker_question", entityId: id, actorUserId: ctx.user.id, actorType: "staff", metadata: { topic: row.topic }, tx });
  });
}

// ---------------------------------------------------------------------------
// Task
// ---------------------------------------------------------------------------

export type PurgeSummary = { declined: number; cleared: number; deleted: number; keepDays: number };

/**
 * worker_questions.purge (daily, also while the switches are off: data minimisation). The keep period counts from the
 * last staff action (updated_at), which the purge itself does not move:
 *   1. questions still waiting after keep_days are declined and their words cleared;
 *   2. unpublished answered or declined questions past keep_days lose the worker's words;
 *   3. unpublished answered or declined rows with no words left are deleted after keep_days + 30 days.
 * Published rows are never touched (their public copy holds no personal data; Remove and erasure clear their words).
 */
export async function purgeWorkerQuestions(now: Date = new Date()): Promise<PurgeSummary> {
  const keepDays = clampKeepDays(await getSetting("worker_questions.keep_days"));
  const { clearBefore, deleteBefore } = purgeCutoffs(keepDays, now);
  const keepUpdatedAt = sql`${workerQuestions.updatedAt}`;
  const handled = inArray(workerQuestions.status, ["answered", "declined"]);

  const summary = await db.transaction(async (tx) => {
    const declined = await tx
      .update(workerQuestions)
      .set({ status: "declined", question: null, updatedAt: keepUpdatedAt })
      .where(and(eq(workerQuestions.status, "new"), lt(workerQuestions.createdAt, clearBefore)))
      .returning({ id: workerQuestions.id });
    const cleared = await tx
      .update(workerQuestions)
      .set({ question: null, updatedAt: keepUpdatedAt })
      .where(and(handled, isNull(workerQuestions.publishedAt), isNotNull(workerQuestions.question), lt(workerQuestions.updatedAt, clearBefore)))
      .returning({ id: workerQuestions.id });
    const deleted = await tx
      .delete(workerQuestions)
      .where(and(handled, isNull(workerQuestions.publishedAt), isNull(workerQuestions.question), lt(workerQuestions.updatedAt, deleteBefore)))
      .returning({ id: workerQuestions.id });
    return { declined: declined.length, cleared: cleared.length, deleted: deleted.length };
  });
  if (summary.declined || summary.cleared || summary.deleted) {
    await audit({ action: "worker_question.purged", entityType: "worker_question", actorType: "system", metadata: { ...summary, keepDays } });
  }
  return { ...summary, keepDays };
}
