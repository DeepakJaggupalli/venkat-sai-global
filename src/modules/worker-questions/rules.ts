/**
 * Pure rules of the worker questions (client-safe): text cleaning, setting bounds, the public wording per language and
 * the purge cut-off dates.
 */
import {
  WORKER_QUESTION_TRANSLATION_LOCALES,
  type WorkerQuestionTranslationLocale,
  type WorkerQuestionTranslations,
} from "@/db/schema/worker-questions";

import { DELETE_GRACE_DAYS, KEEP_DAYS_BOUNDS, MAX_OPEN_BOUNDS } from "./constants";

const DAY_MS = 24 * 60 * 60 * 1000;

// Control characters except tab and line feed (carriage returns are folded into line feeds first).
const CONTROL_CHARS = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B\u2028\u2029\uFEFF]/g;

/** Typed text without control characters, at most two blank lines in a row, trimmed (empty = null). */
export function cleanText(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const text = raw
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL_CHARS, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text || null;
}

function clamp(value: unknown, bounds: { default: number; min: number; max: number }): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : bounds.default;
  return Math.min(bounds.max, Math.max(bounds.min, n));
}

/** worker_questions.max_open within its bounds. */
export function clampMaxOpen(value: unknown): number {
  return clamp(value, MAX_OPEN_BOUNDS);
}

/** worker_questions.keep_days within its bounds. */
export function clampKeepDays(value: unknown): number {
  return clamp(value, KEEP_DAYS_BOUNDS);
}

/** Dates of the daily purge: clear the worker's words before `clearBefore`, delete empty rows before `deleteBefore`. */
export function purgeCutoffs(keepDays: number, now: Date): { clearBefore: Date; deleteBefore: Date } {
  return {
    clearBefore: new Date(now.getTime() - keepDays * DAY_MS),
    deleteBefore: new Date(now.getTime() - (keepDays + DELETE_GRACE_DAYS) * DAY_MS),
  };
}

/** Hindi / Telugu wording of the public copy as typed on the publish form (a language is kept only with both texts). */
export function toTranslations(input: Partial<Record<`${WorkerQuestionTranslationLocale}Question` | `${WorkerQuestionTranslationLocale}Answer`, string | undefined>>): WorkerQuestionTranslations {
  const out: WorkerQuestionTranslations = {};
  for (const locale of WORKER_QUESTION_TRANSLATION_LOCALES) {
    const question = cleanText(input[`${locale}Question`]);
    const answer = cleanText(input[`${locale}Answer`]);
    if (question && answer) out[locale] = { question, answer };
  }
  return out;
}

/** hi / te when the reader's language may have staff-typed wording, otherwise null (English). */
export function translationLocale(locale: string | null | undefined): WorkerQuestionTranslationLocale | null {
  return (WORKER_QUESTION_TRANSLATION_LOCALES as readonly string[]).includes(locale ?? "") ? (locale as WorkerQuestionTranslationLocale) : null;
}

export type PublicWording = {
  question: string;
  answer: string;
  /** Language of the text (for `lang` attributes). */
  lang: "en" | WorkerQuestionTranslationLocale;
  /** A Hindi or Telugu reader sees English because staff typed no wording in their language. */
  shownInEnglish: boolean;
};

/** The public copy in the reader's language where staff typed it (question and answer together), else English. */
export function publicWording(row: { publicQuestion: string; publicAnswer: string; translations: WorkerQuestionTranslations }, locale: string | null | undefined): PublicWording {
  const target = translationLocale(locale);
  const typed = target ? row.translations[target] : undefined;
  if (target && typed?.question?.trim() && typed.answer?.trim()) return { question: typed.question.trim(), answer: typed.answer.trim(), lang: target, shownInEnglish: false };
  return { question: row.publicQuestion, answer: row.publicAnswer, lang: "en", shownInEnglish: target !== null };
}
