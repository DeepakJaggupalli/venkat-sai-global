"use client";

import { AlertTriangle, CircleCheck, ExternalLink, HelpCircle } from "lucide-react";
import type { ReactNode } from "react";

import { formatLabel } from "@/components/messages/labels";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { FLAG_RULES, isEmptyAssessment } from "@/modules/offer-check/rules";
import type { OfferAssessment, OfferCheckerLabels, OfferFlagKey, OfferItemKey, OfferLink, OfferLinkKey } from "@/modules/offer-check/types";

export type ResolvedLinks = Partial<Record<OfferLinkKey, OfferLink>>;

function LinkList({ keys, links, external }: { keys: readonly OfferLinkKey[]; links: ResolvedLinks; external: string }) {
  const shown = keys.flatMap((key) => (links[key] ? [{ key, ...links[key] }] : []));
  if (!shown.length) return null;
  return (
    <ul className="mt-2 flex flex-col gap-1 text-sm">
      {shown.map((l) =>
        l.external ? (
          <li key={l.key}>
            <a href={l.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-teal-strong underline underline-offset-4 hover:no-underline" data-offer-link={l.key}>
              {l.label}
              <ExternalLink aria-hidden="true" className="size-3.5" />
              <span className="sr-only"> {external}</span>
            </a>
          </li>
        ) : (
          <li key={l.key}>
            <a href={l.href} className="font-semibold text-teal-strong underline underline-offset-4 hover:no-underline" data-offer-link={l.key}>
              {l.label}
            </a>
          </li>
        ),
      )}
    </ul>
  );
}

function FlagCard({ flag, tone, badge, title, body, labels, links }: { flag: OfferFlagKey; tone: "red" | "check"; badge: string; title: string; body: string; labels: OfferCheckerLabels; links: ResolvedLinks }) {
  const red = tone === "red";
  const Icon = red ? AlertTriangle : HelpCircle;
  return (
    <li className={red ? "rounded-xl border border-danger/40 bg-danger-soft p-4" : "rounded-xl border border-warning/50 bg-warning-soft p-4"} data-testid={`offer-${tone}-${flag}`}>
      <p className={red ? "flex items-start gap-2 font-semibold text-danger-strong" : "flex items-start gap-2 font-semibold text-warning-strong"}>
        <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
        <span>
          <span className="mr-1 uppercase tracking-wide">{badge}:</span>
          {title}
        </span>
      </p>
      <p className="mt-2 text-sm text-foreground">
        <span className="font-semibold">{labels.result.whatToDo}</span> {body}
      </p>
      <LinkList keys={FLAG_RULES[flag].links} links={links} external={labels.result.external} />
    </li>
  );
}

function Block({ title, children, testId }: { title: string; children: ReactNode; testId: string }) {
  return (
    <div className="space-y-2" data-testid={testId}>
      <h3 className="font-heading text-lg font-semibold text-foreground">{title}</h3>
      {children}
    </div>
  );
}

/**
 * The worker's result, worked out in the browser: a live summary, red flags (icon and the words "Red flag", so colour
 * is never the only signal), things worth checking, what the offer leaves out or leaves unclear, and the questions to
 * ask before signing (printable). It never says an offer is safe.
 */
export function CheckerResults({ assessment, labels, links }: { assessment: OfferAssessment; labels: OfferCheckerLabels; links: ResolvedLinks }) {
  const r = labels.result;
  const empty = isEmptyAssessment(assessment);
  const unansweredCount = assessment.unanswered.length + assessment.unansweredFlags.length;
  const askItems: OfferItemKey[] = [...assessment.missing, ...assessment.unclear];
  const itemLabel = (key: OfferItemKey) => labels.items.item[key].label;

  return (
    <section id="offer-result" aria-labelledby="offer-result-title" className="scroll-mt-24 space-y-6 rounded-2xl border border-border bg-card p-5 sm:p-8" data-testid="offer-result">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 id="offer-result-title" className="font-heading text-xl font-semibold text-foreground sm:text-2xl">
          {r.title}
        </h2>
        {empty ? null : <PrintButton label={r.print} />}
      </div>
      <div aria-live="polite" className="space-y-1 text-base text-foreground" data-testid="offer-summary">
        {empty ? (
          <p>{r.empty}</p>
        ) : (
          <>
            <p className="font-semibold">{formatLabel(r.clear, { count: assessment.clearCount, total: assessment.total })}</p>
            {unansweredCount ? <p className="text-muted-foreground">{formatLabel(unansweredCount === 1 ? r.unanswered.one : r.unanswered.other, { count: unansweredCount })}</p> : null}
          </>
        )}
      </div>

      {empty ? null : (
        <>
          {assessment.red.length ? (
            <Block title={r.redTitle} testId="offer-red-flags">
              <ul className="space-y-3">
                {assessment.red.map((flag) => (
                  <FlagCard key={flag} flag={flag} tone="red" badge={r.redLabel} title={labels.flags.flag[flag].why} body={labels.flags.flag[flag].do} labels={labels} links={links} />
                ))}
              </ul>
            </Block>
          ) : null}

          {assessment.check.length ? (
            <Block title={r.checkTitle} testId="offer-check-flags">
              <ul className="space-y-3">
                {assessment.check.map((flag) => (
                  <FlagCard key={flag} flag={flag} tone="check" badge={r.checkLabel} title={labels.flags.flag[flag].question} body={labels.flags.flag[flag].do} labels={labels} links={links} />
                ))}
              </ul>
            </Block>
          ) : null}

          {assessment.missing.length ? (
            <Block title={r.missingTitle} testId="offer-missing">
              <ul className="list-disc space-y-1 pl-5 text-base text-foreground">
                {assessment.missing.map((key) => (
                  <li key={key}>{itemLabel(key)}</li>
                ))}
              </ul>
            </Block>
          ) : null}

          {assessment.unclear.length ? (
            <Block title={r.unclearTitle} testId="offer-unclear">
              <ul className="list-disc space-y-1 pl-5 text-base text-foreground">
                {assessment.unclear.map((key) => (
                  <li key={key}>{itemLabel(key)}</li>
                ))}
              </ul>
            </Block>
          ) : null}

          {assessment.verdict === "all_written" ? (
            <p className="flex items-start gap-2 rounded-xl border border-success/40 bg-success-soft p-4 font-semibold text-success-strong" data-testid="offer-all-written">
              <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              {r.allWritten}
            </p>
          ) : null}

          <p className="rounded-xl bg-surface-subtle p-4 text-sm text-foreground" data-testid="offer-not-guarantee">
            {r.notGuarantee}
          </p>
        </>
      )}

      <Block title={r.askTitle} testId="offer-questions">
        <p className="text-sm text-muted-foreground">{r.askIntro}</p>
        <ol className="list-decimal space-y-1 pl-5 text-base text-foreground">
          {askItems.map((key) => (
            <li key={key} data-ask={key}>
              {r.ask[key]}
            </li>
          ))}
          {r.askGeneral.map((question) => (
            <li key={question}>{question}</li>
          ))}
        </ol>
      </Block>
    </section>
  );
}
