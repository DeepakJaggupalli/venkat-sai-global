/**
 * Marking for the practice tests (client-safe, pure). It runs in the browser: answers are never sent or stored.
 */
import type { PracticeQuestion } from "./types";

/** Coarse result band: the only part of a score that analytics may record. */
export type ScoreBand = "0-49" | "50-79" | "80-100";

/** Chosen option index per question id. */
export type PracticeAnswers = Readonly<Record<string, number>>;

export type QuestionResult = {
  id: string;
  /** The chosen option, or null when the question was not answered (or the answer is not a valid option). */
  chosenIndex: number | null;
  correct: boolean;
};

export type PracticeScore = {
  correct: number;
  total: number;
  /** Whole percent, rounded. */
  percent: number;
  band: ScoreBand;
  /** One entry per question, in question order. */
  results: QuestionResult[];
};

type MarkableQuestion = Pick<PracticeQuestion, "id" | "options" | "correctIndex">;

export function scoreBand(correct: number, total: number): ScoreBand {
  if (total <= 0) return "0-49";
  const ratio = correct / total;
  if (ratio >= 0.8) return "80-100";
  if (ratio >= 0.5) return "50-79";
  return "0-49";
}

/** Marks every question: an answer counts only when it is a valid option index and the correct one. */
export function scorePracticeTest(questions: readonly MarkableQuestion[], answers: PracticeAnswers): PracticeScore {
  const results = questions.map((q): QuestionResult => {
    const chosen: unknown = answers[q.id];
    const chosenIndex = typeof chosen === "number" && Number.isInteger(chosen) && chosen >= 0 && chosen < q.options.length ? chosen : null;
    return { id: q.id, chosenIndex, correct: chosenIndex === q.correctIndex };
  });
  const correct = results.filter((r) => r.correct).length;
  const total = questions.length;
  return { correct, total, percent: total ? Math.round((correct / total) * 100) : 0, band: scoreBand(correct, total), results };
}

/**
 * WhatsApp share text in the page language, e.g. "I scored 9/12 on the Welder practice test at Venkat Sai Global." and
 * the page link. The server fills the test title, the brand and the link into the catalogue text (practiceQuizLabels);
 * only the score is known in the browser, so this fills {correct} and {total}.
 */
export function practiceShareText(template: string, { correct, total }: { correct: number; total: number }): string {
  return template.replace(/\{(correct|total)\}/g, (_, name: string) => String(name === "correct" ? correct : total));
}
