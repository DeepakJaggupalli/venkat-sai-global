/**
 * Paths, limits and English labels of the worker questions (client-safe, pure data). The Command Centre, the staff
 * alert and the notification templates use these English labels; worker-facing words live in the worker-questions
 * i18n namespace instead (en / hi / te).
 */
import type { Tone } from "@/components/shared/tones";
import type { WorkerQuestionLocale, WorkerQuestionStatus, WorkerQuestionTopic } from "@/db/schema/worker-questions";

export const WORKER_QUESTIONS_PATH = "/talent/questions";
export const WORKER_QUESTIONS_PUBLIC_PATH = "/faqs/workers";
export const WORKER_QUESTIONS_ADMIN_PATH = "/admin/questions";

export function workerQuestionAdminHref(id: string): string {
  return `${WORKER_QUESTIONS_ADMIN_PATH}/${id}`;
}

/** Questions a worker may ask per hour (on top of worker_questions.max_open waiting at a time). */
export const ASK_RATE_LIMIT = { limit: 5, windowSeconds: 60 * 60 } as const;

/** Bounds of the settings (the same as the settings catalogue), used when a stored value is out of range. */
export const MAX_OPEN_BOUNDS = { default: 3, min: 1, max: 10 } as const;
export const KEEP_DAYS_BOUNDS = { default: 365, min: 30, max: 1095 } as const;
/** Days after the keep period before an empty, unpublished row is deleted. */
export const DELETE_GRACE_DAYS = 30;

export const TOPIC_LABELS: Record<WorkerQuestionTopic, string> = {
  applying: "Applying for a job",
  trade_test: "Trade test and interview",
  documents: "Passport and documents",
  medical_visa: "Medical and visa",
  travel: "Travel and arrival",
  salary_contract: "Salary and contract",
  life_abroad: "Life and work abroad",
  fees_safety: "Fees and safety",
  other: "Something else",
};

export const STATUS_LABELS: Record<WorkerQuestionStatus, string> = {
  new: "Waiting for an answer",
  answered: "Answered",
  declined: "Declined",
};

export const STATUS_TONE: Record<WorkerQuestionStatus, Tone> = {
  new: "warning",
  answered: "success",
  declined: "neutral",
};

export const LOCALE_NAMES: Record<WorkerQuestionLocale, string> = { en: "English", hi: "Hindi", te: "Telugu" };

/** Tabs of the staff queue: the three statuses and the questions on the website. */
export const QUEUE_TABS = ["new", "answered", "declined", "published"] as const;
export type QueueTab = (typeof QUEUE_TABS)[number];

export const QUEUE_TAB_LABELS: Record<QueueTab, string> = {
  new: "New",
  answered: "Answered",
  declined: "Declined",
  published: "On the website",
};
