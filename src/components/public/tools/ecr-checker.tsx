"use client";

import { CircleAlert, CircleCheck, ExternalLink, Info, RotateCcw, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { formatLabel } from "@/components/messages/labels";
import { AnswerChoice } from "@/components/public/offer-check/answer-choice";
import { cn } from "@/lib/utils";
import { decideEcr, ECR_OTHER_DESTINATION, ECR_PASSPORTS, ECR_PURPOSES, ECR_SOURCES, type EcrAnswers, type EcrVerdict } from "@/modules/worker-tools/ecr";
import type { EcrCheckerLabels, EcrCountryOption } from "@/modules/worker-tools/types";

const TOTAL_STEPS = 3;

/** Verdict box: colour plus an icon and the words, so colour is never the only signal. */
const VERDICT_STYLE: Record<EcrVerdict, { box: string; icon: typeof Info }> = {
  needed: { box: "border-info/40 bg-info-soft text-foreground", icon: CircleAlert },
  not_needed: { box: "border-success/40 bg-success-soft text-success-strong", icon: CircleCheck },
  find_passport: { box: "border-info/40 bg-info-soft text-foreground", icon: Info },
  check: { box: "border-warning/50 bg-warning-soft text-warning-strong", icon: Info },
  do_not_travel: { box: "border-danger/40 bg-danger-soft text-danger-strong", icon: TriangleAlert },
};

function StepLabel({ text, step }: { text: string; step: number }) {
  return <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{formatLabel(text, { step, total: TOTAL_STEPS })}</p>;
}

/**
 * "Do I need emigration clearance (ECR)?": three questions, one after the other, then the answer in plain words with
 * the official source of every sentence. Answers stay in React memory only (never sent, stored or put in the URL).
 */
export function EcrChecker({ labels, countries }: { labels: EcrCheckerLabels; countries: readonly EcrCountryOption[] }) {
  const [answers, setAnswers] = useState<EcrAnswers>({});
  const outcome = decideEcr(answers, countries.map((c) => ({ slug: c.slug, name: c.label, ecr: c.ecr })));
  const countryLabel = countries.find((c) => c.slug === outcome?.country)?.label ?? "";
  const style = outcome ? VERDICT_STYLE[outcome.verdict] : null;

  return (
    <div className="space-y-8" data-testid="ecr-checker">
      <div className="space-y-6 rounded-3xl border border-border bg-white p-5 sm:p-8">
        <div>
          <StepLabel text={labels.step} step={1} />
          <AnswerChoice
            name="ecr-passport"
            legend={labels.passport.legend}
            hint={labels.passport.hint}
            options={ECR_PASSPORTS.map((value) => ({ value, label: labels.passport.options[value] }))}
            value={answers.passport}
            onChange={(passport) => setAnswers((a) => ({ ...a, passport }))}
            testId="ecr-passport"
          />
        </div>
        {answers.passport ? (
          <div>
            <StepLabel text={labels.step} step={2} />
            <AnswerChoice
              name="ecr-destination"
              legend={labels.destination.legend}
              hint={labels.destination.hint}
              options={[...countries.map((c) => ({ value: c.slug, label: c.label })), { value: ECR_OTHER_DESTINATION, label: labels.destination.other }]}
              value={answers.destination}
              onChange={(destination) => setAnswers((a) => ({ ...a, destination }))}
              testId="ecr-destination"
            />
          </div>
        ) : null}
        {answers.passport && answers.destination ? (
          <div>
            <StepLabel text={labels.step} step={3} />
            <AnswerChoice
              name="ecr-purpose"
              legend={labels.purpose.legend}
              hint={labels.purpose.hint}
              options={ECR_PURPOSES.map((value) => ({ value, label: labels.purpose.options[value] }))}
              value={answers.purpose}
              onChange={(purpose) => setAnswers((a) => ({ ...a, purpose }))}
              testId="ecr-purpose"
            />
          </div>
        ) : null}
      </div>

      <section aria-labelledby="ecr-result-title" aria-live="polite" className="space-y-4" data-testid="ecr-result">
        <h2 id="ecr-result-title" className="font-heading text-xl font-semibold text-foreground sm:text-2xl">
          {labels.resultTitle}
        </h2>
        {outcome && style ? (
          <>
            <p className={cn("flex items-start gap-3 rounded-2xl border p-4 text-base font-semibold", style.box)} data-testid="ecr-verdict" data-verdict={outcome.verdict}>
              <style.icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              {labels.verdict[outcome.verdict]}
            </p>
            <ol className="space-y-3">
              {outcome.findings.map((f) => (
                <li key={f.key} className="rounded-2xl border border-border bg-white p-4" data-testid={`ecr-finding-${f.key}`}>
                  <p className="text-base leading-7 text-foreground">{formatLabel(labels.finding[f.key], { country: countryLabel })}</p>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {labels.sourceLabel}{" "}
                    {f.sources.map((s, i) => (
                      <span key={s}>
                        {i > 0 ? ", " : null}
                        <a href={ECR_SOURCES[s]} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-teal-strong underline-offset-4 hover:underline">
                          {labels.sources[s]}
                          <ExternalLink aria-hidden="true" className="size-3.5" />
                          <span className="sr-only"> {labels.external}</span>
                        </a>
                      </span>
                    ))}
                  </p>
                </li>
              ))}
            </ol>
            <p className="text-sm text-muted-foreground">{labels.notAdvice}</p>
            <button
              type="button"
              onClick={() => setAnswers({})}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-white px-5 text-sm font-semibold text-foreground transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              data-print="hide"
              data-testid="ecr-restart"
            >
              <RotateCcw aria-hidden="true" className="size-4" />
              {labels.restart}
            </button>
          </>
        ) : (
          <p className="rounded-2xl border border-dashed border-border bg-white p-4 text-base text-muted-foreground">{labels.empty}</p>
        )}
      </section>
    </div>
  );
}
