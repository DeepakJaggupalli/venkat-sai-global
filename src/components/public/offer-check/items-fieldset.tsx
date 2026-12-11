"use client";

import { ITEM_ANSWERS, OFFER_ITEM_GROUPS } from "@/modules/offer-check/rules";
import type { ItemAnswer, OfferCheckerLabels, OfferItemGroup, OfferItemKey } from "@/modules/offer-check/types";

import { AnswerChoice } from "./answer-choice";

const GROUPS = Object.entries(OFFER_ITEM_GROUPS) as [OfferItemGroup, readonly OfferItemKey[]][];

/** The 19 points an offer should state, in five groups; each answered Written clearly / Not clear / Not written. */
export function ItemsFieldset({
  labels,
  answers,
  onAnswer,
}: {
  labels: OfferCheckerLabels["items"];
  answers: Partial<Record<OfferItemKey, ItemAnswer>>;
  onAnswer: (key: OfferItemKey, answer: ItemAnswer) => void;
}) {
  const options = ITEM_ANSWERS.map((value) => ({ value, label: labels.answers[value] }));
  return (
    <section id="offer-items" aria-labelledby="offer-items-title" className="scroll-mt-24 space-y-6 rounded-2xl border border-border bg-card p-5 sm:p-8">
      <div className="space-y-2">
        <h2 id="offer-items-title" className="font-heading text-xl font-semibold text-foreground sm:text-2xl">
          {labels.title}
        </h2>
        <p className="text-base leading-7 text-muted-foreground">{labels.intro}</p>
      </div>
      {GROUPS.map(([group, keys]) => (
        <div key={group} role="group" aria-labelledby={`offer-group-${group}`} data-offer-group>
          <h3 id={`offer-group-${group}`} className="font-heading text-lg font-semibold text-navy">
            {labels.groups[group]}
          </h3>
          {keys.map((key) => (
            <AnswerChoice
              key={key}
              name={`offer-item-${key}`}
              legend={labels.item[key].label}
              hint={labels.item[key].hint}
              options={options}
              value={answers[key]}
              onChange={(answer) => onAnswer(key, answer)}
              testId={`offer-item-${key}`}
            />
          ))}
        </div>
      ))}
    </section>
  );
}
