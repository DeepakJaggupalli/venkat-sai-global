"use client";

import { FLAG_ANSWERS, OFFER_FLAG_KEYS } from "@/modules/offer-check/rules";
import type { FlagAnswer, OfferCheckerLabels, OfferFlagKey } from "@/modules/offer-check/types";

import { AnswerChoice } from "./answer-choice";

/** The 8 warning-sign questions, each answered Yes / No / Not sure. */
export function FlagsFieldset({
  labels,
  answers,
  onAnswer,
}: {
  labels: OfferCheckerLabels["flags"];
  answers: Partial<Record<OfferFlagKey, FlagAnswer>>;
  onAnswer: (key: OfferFlagKey, answer: FlagAnswer) => void;
}) {
  const options = FLAG_ANSWERS.map((value) => ({ value, label: labels.answers[value] }));
  return (
    <section id="offer-flags" aria-labelledby="offer-flags-title" className="scroll-mt-24 space-y-2 rounded-2xl border border-border bg-card p-5 sm:p-8">
      <h2 id="offer-flags-title" className="font-heading text-xl font-semibold text-foreground sm:text-2xl">
        {labels.title}
      </h2>
      <p className="text-base leading-7 text-muted-foreground">{labels.intro}</p>
      <div>
        {OFFER_FLAG_KEYS.map((key) => (
          <AnswerChoice
            key={key}
            name={`offer-flag-${key}`}
            legend={labels.flag[key].question}
            options={options}
            value={answers[key]}
            onChange={(answer) => onAnswer(key, answer)}
            testId={`offer-flag-${key}`}
          />
        ))}
      </div>
    </section>
  );
}
