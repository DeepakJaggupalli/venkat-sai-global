/**
 * Moderated worker questions and answers (ops.worker_questions). Layer 58 — after core (users); imports nothing from a
 * later layer.
 *
 * A signed-in worker asks a general question in the People Portal (talent.worker_questions); staff answer it privately
 * in the Command Centre. Staff may then publish a rewritten copy for /faqs/workers (site.worker_questions): the public
 * question and answer are typed by staff in English with optional Hindi and Telugu wording, never the worker's own
 * words, name or any personal detail. Personal problems go to Urgent help or Support, not here.
 *
 * Privacy (DPDP): `question` is the worker's own text, private to the worker and staff with support.view. It is cleared
 * (set null) when the worker removes the question or their account, and by the daily purge after the keep period for
 * questions that were never published. A published public copy stays (it holds no personal data).
 */
import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";

import { emptyJsonObject, pk, timestamps, tstz } from "./_shared";
import { users } from "./core";

/** General topics (labels in the worker-questions namespace). */
export const WORKER_QUESTION_TOPICS = ["applying", "trade_test", "documents", "medical_visa", "travel", "salary_contract", "life_abroad", "fees_safety", "other"] as const;
export type WorkerQuestionTopic = (typeof WORKER_QUESTION_TOPICS)[number];

/** new = waiting for staff · answered = the worker sees the answer · declined = not answered here (the worker is pointed to Support). */
export const WORKER_QUESTION_STATUSES = ["new", "answered", "declined"] as const;
export type WorkerQuestionStatus = (typeof WORKER_QUESTION_STATUSES)[number];

/** Language the worker asked in (the People Portal languages). */
export const WORKER_QUESTION_LOCALES = ["en", "hi", "te"] as const;
export type WorkerQuestionLocale = (typeof WORKER_QUESTION_LOCALES)[number];

/** Hindi and Telugu wording of the public copy (English is in the columns). */
export const WORKER_QUESTION_TRANSLATION_LOCALES = ["hi", "te"] as const;
export type WorkerQuestionTranslationLocale = (typeof WORKER_QUESTION_TRANSLATION_LOCALES)[number];

export const WORKER_QUESTION_MAX = 600;
export const WORKER_ANSWER_MAX = 2000;
export const WORKER_PUBLIC_QUESTION_MAX = 300;
export const WORKER_PUBLIC_ANSWER_MAX = 3000;

export type WorkerQuestionTranslation = { question: string; answer: string };
export type WorkerQuestionTranslations = Partial<Record<WorkerQuestionTranslationLocale, WorkerQuestionTranslation>>;

export const workerQuestions = pgTable(
  "worker_questions",
  {
    id: pk(),
    /** The worker who asked; null after the account is erased. */
    askedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    askedLocale: text({ enum: WORKER_QUESTION_LOCALES }).notNull().default("en"),
    topic: text({ enum: WORKER_QUESTION_TOPICS }).notNull().default("other"),
    /** The worker's own words (private). Null once removed by the worker, erased, or purged after the keep period. */
    question: text(),
    status: text({ enum: WORKER_QUESTION_STATUSES }).notNull().default("new"),
    /** Private reply shown to the worker in the People Portal (any language staff type). */
    answer: text(),
    answeredByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    answeredAt: tstz(),
    /** Public copy for /faqs/workers, rewritten by staff in English: no names, phone numbers or personal details. */
    publicQuestion: text(),
    publicAnswer: text(),
    translations: jsonb().$type<WorkerQuestionTranslations>().notNull().default(emptyJsonObject),
    /** Set = shown on /faqs/workers (needs content.publish). Cleared to take it down; the copy is kept. */
    publishedAt: tstz(),
    publishedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    // Staff queue (status, newest first) and the worker's own list.
    index("worker_questions_status_idx").on(t.status, t.createdAt),
    index("worker_questions_asked_by_idx").on(t.askedByUserId),
    index("worker_questions_answered_by_idx").on(t.answeredByUserId),
    index("worker_questions_published_by_idx").on(t.publishedByUserId),
    // Public page: published questions by topic.
    index("worker_questions_public_idx").on(t.topic, t.publishedAt).where(sql`${t.publishedAt} is not null`),
    check("worker_questions_question_chk", sql`${t.question} is null or (btrim(${t.question}) <> '' and char_length(${t.question}) <= 600)`),
    check("worker_questions_answer_chk", sql`${t.answer} is null or char_length(${t.answer}) <= 2000`),
    check("worker_questions_answered_chk", sql`${t.status} <> 'answered' or (${t.answer} is not null and btrim(${t.answer}) <> '')`),
    check("worker_questions_public_question_chk", sql`${t.publicQuestion} is null or char_length(${t.publicQuestion}) <= 300`),
    check("worker_questions_public_answer_chk", sql`${t.publicAnswer} is null or char_length(${t.publicAnswer}) <= 3000`),
    check(
      "worker_questions_published_chk",
      sql`${t.publishedAt} is null or (${t.status} = 'answered' and ${t.publicQuestion} is not null and btrim(${t.publicQuestion}) <> '' and ${t.publicAnswer} is not null and btrim(${t.publicAnswer}) <> '')`,
    ),
    check("worker_questions_translations_chk", sql`jsonb_typeof(${t.translations}) = 'object'`),
  ],
);

export type WorkerQuestionRow = typeof workerQuestions.$inferSelect;
