/**
 * Translated labels for the practice test components (client-safe). The server builds them from the
 * `practice-tests` catalogue (src/modules/practice-tests/i18n.ts) and passes plain strings, as for the check-in forms.
 */
import type { ScoreBand } from "@/modules/practice-tests/score";

export type PracticeQuizLabels = {
  heading: string;
  /** "{count}": the number of questions. */
  intro: string;
  submit: string;
  /** "{answered}", "{total}". */
  progress: string;
  /** "{correct}", "{total}". */
  score: string;
  /** "{percent}". */
  percent: string;
  band: Record<ScoreBand, string>;
  retry: string;
  share: string;
  /** Screen-reader end of the share link, with a leading space. */
  shareSr: string;
  /** WhatsApp text with the title, brand and link filled in; "{correct}" and "{total}" are left for the browser. */
  shareText: string;
  yourAnswers: string;
  right: string;
  wrong: string;
  notAnswered: string;
  yourAnswer: string;
  rightAnswer: string;
};

export type PracticeNoteLabels = { title: string; body: string };

export type PracticeNextStepLabels = { book: string; sendCv: string };

/** Fills "{name}" placeholders whose values are only known in the browser (counts, the score). */
export function fillLabel(template: string, vars: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (vars[name] !== undefined ? String(vars[name]) : match));
}
