import "server-only";

import { and, asc, count, desc, eq, isNotNull, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { users, workerQuestions } from "@/db/schema";
import type { WorkerQuestionTopic } from "@/db/schema/worker-questions";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { logDataAccess } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";

import type { QueueTab } from "./constants";

/**
 * Reads of the worker questions. Workers read only their own rows (scoped by user id); the staff queue never returns
 * the asker's name, and the detail shows it only to staff with candidates.view. Reading a worker's own words is logged.
 */

// ---------------------------------------------------------------------------
// Worker
// ---------------------------------------------------------------------------

export type MyQuestion = Pick<typeof workerQuestions.$inferSelect, "id" | "topic" | "question" | "status" | "answer" | "answeredAt" | "publishedAt" | "createdAt">;

/** The signed-in worker's questions, newest first (the page shows the latest 100; the export passes no limit). */
export async function listMyQuestions(userId: string, opts: { limit?: number } = { limit: 100 }): Promise<MyQuestion[]> {
  const query = db
    .select({
      id: workerQuestions.id,
      topic: workerQuestions.topic,
      question: workerQuestions.question,
      status: workerQuestions.status,
      answer: workerQuestions.answer,
      answeredAt: workerQuestions.answeredAt,
      publishedAt: workerQuestions.publishedAt,
      createdAt: workerQuestions.createdAt,
    })
    .from(workerQuestions)
    .where(eq(workerQuestions.askedByUserId, userId))
    .orderBy(desc(workerQuestions.createdAt))
    .$dynamic();
  return opts.limit ? query.limit(opts.limit) : query;
}

/** Privacy export (Data rights): the person's own questions and the office's answers. */
export async function questionsForExport(userId: string): Promise<Record<string, unknown>[]> {
  const rows = await listMyQuestions(userId, {});
  return rows.map((r) => ({
    topic: r.topic,
    askedAt: r.createdAt.toISOString(),
    status: r.status,
    question: r.question,
    answer: r.answer,
    answeredAt: r.answeredAt?.toISOString() ?? null,
    publishedOnWebsite: r.publishedAt !== null,
  }));
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

function tabFilter(tab: QueueTab): SQL {
  return tab === "published" ? isNotNull(workerQuestions.publishedAt) : eq(workerQuestions.status, tab);
}

/** Number of questions per queue tab. */
export async function countQueue(): Promise<Record<QueueTab, number>> {
  const [byStatus, [published]] = await Promise.all([
    db.select({ status: workerQuestions.status, n: count() }).from(workerQuestions).groupBy(workerQuestions.status),
    db.select({ n: count() }).from(workerQuestions).where(isNotNull(workerQuestions.publishedAt)),
  ]);
  const out: Record<QueueTab, number> = { new: 0, answered: 0, declined: 0, published: published?.n ?? 0 };
  for (const row of byStatus) out[row.status] = row.n;
  return out;
}

export type QueueItem = Pick<typeof workerQuestions.$inferSelect, "id" | "topic" | "askedLocale" | "status" | "publishedAt" | "createdAt">;

/** One page of a queue tab, newest first (no names, no text). */
export async function listQueue(filter: { tab: QueueTab; topic?: WorkerQuestionTopic }, page: PageQuery): Promise<Paginated<QueueItem>> {
  const where = and(tabFilter(filter.tab), filter.topic ? eq(workerQuestions.topic, filter.topic) : undefined);
  const [items, [total]] = await Promise.all([
    db
      .select({
        id: workerQuestions.id,
        topic: workerQuestions.topic,
        askedLocale: workerQuestions.askedLocale,
        status: workerQuestions.status,
        publishedAt: workerQuestions.publishedAt,
        createdAt: workerQuestions.createdAt,
      })
      .from(workerQuestions)
      .where(where)
      .orderBy(desc(workerQuestions.createdAt), desc(workerQuestions.id))
      .limit(page.pageSize)
      .offset(page.offset),
    db.select({ n: count() }).from(workerQuestions).where(where),
  ]);
  return paginated(items, total?.n ?? 0, page);
}

export type QuestionDetail = typeof workerQuestions.$inferSelect & {
  /** Account display name: only for staff with candidates.view (null otherwise, or once removed). */
  askerName: string | null;
  answeredByName: string | null;
  publishedByName: string | null;
};

/** One question for the detail page (support.view). Reading the worker's own words is logged as support data. */
export async function getQuestionDetail(ctx: StaffContext, id: string): Promise<QuestionDetail | null> {
  if (!staffCan(ctx, "support.view")) return null;
  const asker = alias(users, "asker");
  const answeredBy = alias(users, "answered_by");
  const publishedBy = alias(users, "published_by");
  const [row] = await db
    .select({ q: workerQuestions, askerName: asker.displayName, answeredByName: answeredBy.displayName, publishedByName: publishedBy.displayName })
    .from(workerQuestions)
    .leftJoin(asker, eq(asker.id, workerQuestions.askedByUserId))
    .leftJoin(answeredBy, eq(answeredBy.id, workerQuestions.answeredByUserId))
    .leftJoin(publishedBy, eq(publishedBy.id, workerQuestions.publishedByUserId))
    .where(eq(workerQuestions.id, id))
    .limit(1);
  if (!row) return null;
  if (row.q.question) {
    await logDataAccess({
      actorUserId: ctx.user.id,
      subjectType: "worker_question",
      subjectId: row.q.id,
      subjectUserId: row.q.askedByUserId,
      dataCategory: "support",
      accessType: "view",
      reason: "Answer a worker question",
    });
  }
  return {
    ...row.q,
    askerName: staffCan(ctx, "candidates.view") ? row.askerName : null,
    answeredByName: row.answeredByName,
    publishedByName: row.publishedByName,
  };
}

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------

export type PublishedQuestion = Pick<typeof workerQuestions.$inferSelect, "id" | "topic" | "translations" | "publishedAt"> & { publicQuestion: string; publicAnswer: string };

/** Every question on /faqs/workers (staff-written copies only), newest first within a topic. */
export async function listPublishedQuestions(): Promise<PublishedQuestion[]> {
  const rows = await db
    .select({
      id: workerQuestions.id,
      topic: workerQuestions.topic,
      publicQuestion: workerQuestions.publicQuestion,
      publicAnswer: workerQuestions.publicAnswer,
      translations: workerQuestions.translations,
      publishedAt: workerQuestions.publishedAt,
    })
    .from(workerQuestions)
    .where(and(isNotNull(workerQuestions.publishedAt), eq(workerQuestions.status, "answered")))
    .orderBy(asc(workerQuestions.topic), desc(workerQuestions.publishedAt))
    .limit(500);
  return rows.flatMap((r) => (r.publicQuestion && r.publicAnswer ? [{ ...r, publicQuestion: r.publicQuestion, publicAnswer: r.publicAnswer }] : []));
}
