/**
 * Questions pasted as plain text (client-safe, pure). One question, then its options; mark the right option with *.
 * Blank lines between questions are optional.
 *
 *   1. What does SMAW stand for?
 *   a) Shielded metal arc welding *
 *   b) Submerged metal arc welding
 *   c) Stud metal arc welding
 */
export type ParsedQuestion = { question: string; options: string[]; correctIndex: number };

const OPTION = /^\(?([a-fA-F])[).:-]\s+(.+)$/;
const NUMBERED = /^(?:Q\s*)?\d{1,3}[).:-]\s*/i;

export function parseQuestions(text: string): { questions: ParsedQuestion[]; errors: string[] } {
  const questions: ParsedQuestion[] = [];
  const errors: string[] = [];
  let current: { question: string; options: string[]; correct: number[] } | null = null;

  const close = () => {
    if (!current) return;
    const label = current.question.slice(0, 60);
    if (current.options.length < 2) errors.push(`"${label}": needs at least 2 options`);
    else if (current.options.length > 6) errors.push(`"${label}": at most 6 options`);
    else if (current.correct.length !== 1) errors.push(`"${label}": mark exactly one right option with *`);
    else questions.push({ question: current.question, options: current.options, correctIndex: current.correct[0]! });
    current = null;
  };

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const opt = line.match(OPTION);
    if (opt && current) {
      let value = opt[2]!.trim();
      const isCorrect = /\*\s*$/.test(value) || /^\*/.test(value);
      value = value.replace(/^\*\s*/, "").replace(/\s*\*\s*$/, "").trim();
      if (isCorrect) current.correct.push(current.options.length);
      current.options.push(value.slice(0, 300));
      continue;
    }
    close();
    current = { question: line.replace(NUMBERED, "").trim().slice(0, 1000), options: [], correct: [] };
  }
  close();
  return { questions: questions.slice(0, 200), errors };
}
