"use client";

import { CheckCircle2, RotateCcw, XCircle } from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";

import { WhatsAppIcon } from "@/components/public/contact-links";
import { CONTACT_BUTTON_STYLES } from "@/components/public/requirements/contact-buttons";
import { cn } from "@/lib/utils";
import { track } from "@/modules/analytics/client";
import type { PracticeLocale } from "@/modules/practice-tests/locales";
import { practiceShareText, scorePracticeTest, type PracticeScore } from "@/modules/practice-tests/score";
import type { PracticeQuestion } from "@/modules/practice-tests/types";
import { whatsappShareHref } from "@/modules/recruitment-posters/share";

import { fillLabel, type PracticeQuizLabels } from "./labels";

/** Analytics form id: form_started / form_submitted carry only this, the test slug, the language and the score band. */
const FORM_ID = "practice_test";

const SUBMIT_CLASS =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-foreground px-6 text-base font-semibold text-white transition-colors hover:bg-[#26262b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Moves focus to the element when it mounts (a stable function, so React calls it once per mount). */
function focusOnMount(element: HTMLElement | null) {
  element?.focus();
}

type PracticeQuizProps = {
  slug: string;
  /** e.g. "Welder practice test": the form's accessible name. */
  title: string;
  /** In the page language; the ids, option order and correct index are always the English test's. */
  questions: readonly PracticeQuestion[];
  /** Language the questions are shown in (analytics `lang`). */
  locale: PracticeLocale;
  /** Everything the quiz says, in the page language (built on the server). */
  labels: PracticeQuizLabels;
  /** Server-rendered next steps after the score (book a trade test, send your CV), each behind its own switch. */
  nextSteps?: ReactNode;
};

/**
 * One practice test: every question on one page as a radio group, marked in the browser on submit (nothing is sent
 * or stored), then the score, each question marked right or wrong with its explanation, "Try again", the next steps
 * and a WhatsApp share link. Focus moves to the score, and back to the first question on "Try again".
 */
export function PracticeQuiz({ slug, title, questions, locale, labels, nextSteps }: PracticeQuizProps) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [score, setScore] = useState<PracticeScore | null>(null);
  const [retried, setRetried] = useState(false);
  const started = useRef(false);

  const choose = (questionId: string, optionIndex: number) => {
    if (!started.current) {
      started.current = true;
      track("form_started", { formId: FORM_ID, test: slug, lang: locale });
    }
    setAnswers((current) => ({ ...current, [questionId]: optionIndex }));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = scorePracticeTest(questions, answers);
    setScore(result);
    track("form_submitted", { formId: FORM_ID, test: slug, lang: locale, band: result.band });
  };

  const tryAgain = () => {
    started.current = false;
    setAnswers({});
    setScore(null);
    setRetried(true);
  };

  if (score) {
    const shareHref = whatsappShareHref(practiceShareText(labels.shareText, score));
    return (
      <section aria-labelledby="practice-score" className="space-y-8" data-testid="practice-result">
        <div className="rounded-3xl border border-border bg-white p-6 sm:p-8">
          <h2 id="practice-score" ref={focusOnMount} tabIndex={-1} className="font-heading text-3xl font-bold text-navy focus:outline-none" data-testid="practice-score">
            {fillLabel(labels.score, { correct: score.correct, total: score.total })}
          </h2>
          <p className="mt-2 text-lg text-muted-foreground">
            {fillLabel(labels.percent, { percent: score.percent })} {labels.band[score.band]}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" onClick={tryAgain} className={CONTACT_BUTTON_STYLES.outline} data-testid="practice-retry">
              <RotateCcw aria-hidden="true" />
              {labels.retry}
            </button>
            {nextSteps}
            <a href={shareHref} target="_blank" rel="noopener noreferrer" className={CONTACT_BUTTON_STYLES.whatsapp} data-testid="practice-share">
              <WhatsAppIcon className="text-green-strong" />
              <span>{labels.share}</span>
              <span className="sr-only">{labels.shareSr}</span>
            </a>
          </div>
        </div>

        <div>
          <h3 className="font-heading text-xl font-semibold text-navy">{labels.yourAnswers}</h3>
          <ol className="mt-4 space-y-4">
            {questions.map((q, n) => {
              // Results are in question order (scorePracticeTest).
              const { chosenIndex: chosen, correct: right } = score.results[n];
              return (
                <li key={q.id} className="rounded-3xl border border-border bg-white p-5 sm:p-6" data-testid="practice-review" data-correct={right}>
                  <p className="font-semibold text-foreground">
                    {n + 1}. {q.question}
                  </p>
                  {/* Dark text on the green tint: text-success-strong on bg-success-soft is just under 4.5:1. */}
                  <p className={cn("mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold", right ? "bg-success-soft text-foreground" : "bg-danger-soft text-danger-strong")}>
                    {right ? <CheckCircle2 aria-hidden="true" className="size-4 text-success-strong" /> : <XCircle aria-hidden="true" className="size-4" />}
                    {right ? labels.right : chosen === null ? labels.notAnswered : labels.wrong}
                  </p>
                  {chosen !== null ? (
                    <p className="mt-3 text-foreground">
                      <span className="font-medium">{labels.yourAnswer}</span> {q.options[chosen]}
                    </p>
                  ) : null}
                  {right ? null : (
                    <p className={cn("text-foreground", chosen === null ? "mt-3" : "mt-1")}>
                      <span className="font-medium">{labels.rightAnswer}</span> {q.options[q.correctIndex]}
                    </p>
                  )}
                  <p className="mt-3 leading-relaxed text-muted-foreground">{q.explanation}</p>
                </li>
              );
            })}
          </ol>
        </div>

        <button type="button" onClick={tryAgain} className={CONTACT_BUTTON_STYLES.outline}>
          <RotateCcw aria-hidden="true" />
          {labels.retry}
        </button>
      </section>
    );
  }

  const answered = questions.filter((q) => answers[q.id] !== undefined).length;
  return (
    <form onSubmit={submit} aria-label={title} data-testid="practice-quiz">
      <h2 ref={retried ? focusOnMount : undefined} tabIndex={-1} className="font-heading text-2xl font-semibold text-navy focus:outline-none">
        {labels.heading}
      </h2>
      <p className="mt-2 text-muted-foreground">{fillLabel(labels.intro, { count: questions.length })}</p>
      <ol className="mt-6 space-y-4">
        {questions.map((q, n) => (
          <li key={q.id} className="rounded-3xl border border-border bg-white p-5 sm:p-6">
            <fieldset>
              <legend className="font-semibold text-foreground">
                {n + 1}. {q.question}
              </legend>
              <div className="mt-4 grid gap-2">
                {q.options.map((option, i) => (
                  <label key={option} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-2xl border border-border px-4 py-3 text-foreground has-checked:border-teal has-checked:bg-teal-soft">
                    <input type="radio" name={`answer-${q.id}`} value={i} checked={answers[q.id] === i} onChange={() => choose(q.id, i)} required className="mt-1 size-4 shrink-0 accent-[var(--brand-teal)]" />
                    <span>{option}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ol>
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <button type="submit" className={SUBMIT_CLASS} data-testid="practice-submit">
          {labels.submit}
        </button>
        <p className="text-sm text-muted-foreground" data-testid="practice-progress">
          {fillLabel(labels.progress, { answered, total: questions.length })}
        </p>
      </div>
    </form>
  );
}
