/**
 * Translated labels for the worker's salary page and the People Portal salary card (client-safe). The server builds
 * them from the `worker-salary` catalogue (src/modules/salary-checks/i18n.ts) and passes plain strings to client forms.
 */
import type { CheckinErrorLabels } from "@/components/checkins/labels";
import type { SalaryCheckAnswer } from "@/db/schema/salary-checks";

export type SalaryQuestionLabels = {
  /** "Did you receive your full salary for November 2026 on time?" (the month is already in it). */
  question: string;
  hint: string;
  answers: Record<SalaryCheckAnswer, string>;
  comment: string;
  commentHint: string;
  private: string;
};

/** What a worker form shows once the answer is sent (the month is already in `already`). */
export type SalaryDoneLabels = { ok: string; problem: string; problemText: string; needHelp: string; already: string };

export type SalaryFormLabels = {
  question: SalaryQuestionLabels;
  send: string;
  sending: string;
  done: SalaryDoneLabels;
  whatsapp: string;
  /** The "I need help" link on the thank-you screen for a problem. */
  needHelp: string;
  errors: CheckinErrorLabels;
};

/** The result both worker actions return: saved (on time or a problem), or the month was already answered. */
export type SalaryAnswerResult = { result: "ok" | "problem" | "already" };
