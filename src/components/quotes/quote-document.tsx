import { BadgeCheck, CircleSlash, Info } from "lucide-react";
import type { ReactNode } from "react";

import { DateText } from "@/components/shared/date-text";
import { MoneyText } from "@/components/shared/money-text";
import { StatusBadge } from "@/components/shared/status-badge";
import type { QuoteView } from "@/modules/quotes/queries";
import { percentText, QUOTE_LINE_KIND_LABELS, QUOTE_STATUS_LABELS, QUOTE_STATUS_TONE, quoteWorkers, WORKERS_NEVER_PAY } from "@/modules/quotes/rules";

/**
 * The quote as the employer reads it (private link and Employer Portal): who it is for, the lines with the fee per
 * worker or the fixed amount, the total in the quote's one currency, validity, payment terms, the terms text, the tax
 * wording staff typed (never a rate made up here) and the fixed line that workers never pay. Never the internal note.
 * `nested`: inside a page with its own h1 (staff and portal pages), so the headings start at h2.
 */
export function QuoteDocument({ view, timeZone, nested = false }: { view: QuoteView; timeZone: string; nested?: boolean }) {
  const workers = quoteWorkers(view.lines);
  const Title = nested ? "h2" : "h1";
  const Section = nested ? "h3" : "h2";
  return (
    <article className="space-y-6" aria-labelledby={`quote-${view.id}-title`} data-testid="quote-document">
      <header className="space-y-3">
        <p className="label-dot">Venkat Sai Global · quote {view.code}</p>
        <Title id={`quote-${view.id}-title`} className={nested ? "text-xl font-semibold text-foreground" : "font-display text-3xl text-foreground"}>
          {view.title}
        </Title>
        <StatusBadge tone={QUOTE_STATUS_TONE[view.shownStatus]} srPrefix="Quote status:">
          {QUOTE_STATUS_LABELS[view.shownStatus]}
        </StatusBadge>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <Fact term="For">{[view.recipientName, view.organizationName].filter(Boolean).join(", ") || "Not named"}</Fact>
          <Fact term="Requirement">
            {view.requirement.code}: {view.requirement.title}
          </Fact>
          <Fact term="Valid until">
            <DateText value={view.validUntil} dateOnly />
          </Fact>
          {view.sentAt ? (
            <Fact term="Sent">
              <DateText value={view.sentAt} timeZone={timeZone} />
            </Fact>
          ) : null}
        </dl>
      </header>

      <section aria-labelledby={`quote-${view.id}-fees`} className="space-y-3">
        <Section id={`quote-${view.id}-fees`} className="text-lg font-semibold text-foreground">
          Fees
        </Section>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[32rem] text-sm">
            <caption className="sr-only">Fees in this quote, in {view.currency}</caption>
            <thead className="bg-surface-subtle text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Item
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Workers
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Fee
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {view.lines.map((line) => (
                <tr key={line.id}>
                  <th scope="row" className="px-3 py-2 text-left font-normal text-foreground">
                    {line.label}
                    <span className="block text-xs text-muted-foreground">{QUOTE_LINE_KIND_LABELS[line.kind]}</span>
                  </th>
                  <td className="px-3 py-2 text-right tabular-nums">{line.kind === "per_worker" ? line.workers : "—"}</td>
                  <td className="px-3 py-2 text-right">
                    <MoneyText amountMinor={line.unitAmountMinor} currency={view.currency} tabular />
                    {line.kind === "per_worker" ? <span className="block text-xs text-muted-foreground">per worker</span> : null}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <MoneyText amountMinor={line.amountMinor} currency={view.currency} tabular />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-border font-semibold">
              <tr>
                <th scope="row" className="px-3 py-2 text-left">
                  Total
                </th>
                <td className="px-3 py-2 text-right tabular-nums">{workers || "—"}</td>
                <td className="px-3 py-2" />
                <td className="px-3 py-2 text-right">
                  <MoneyText amountMinor={view.totalMinor} currency={view.currency} tabular />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">All amounts are in {view.currency}.</p>
      </section>

      <section aria-labelledby={`quote-${view.id}-terms`} className="space-y-3">
        <Section id={`quote-${view.id}-terms`} className="text-lg font-semibold text-foreground">
          Terms
        </Section>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
          <Fact term="Payment">{view.paymentTermsDays !== null ? `Within ${view.paymentTermsDays} ${view.paymentTermsDays === 1 ? "day" : "days"} of the invoice` : "As agreed"}</Fact>
          <Fact term="Advance">{view.advanceBasisPoints ? `${percentText(view.advanceBasisPoints)} of the total, invoiced on acceptance` : "No advance"}</Fact>
          <Fact term="Free replacement">{view.replacementDays ? `Within ${view.replacementDays} days of joining` : "Not offered"}</Fact>
        </dl>
        {view.terms ? <p className="text-sm whitespace-pre-line text-foreground">{view.terms}</p> : null}
        {view.taxNote ? <p className="text-sm text-muted-foreground">Tax: {view.taxNote}</p> : null}
        <p className="flex items-start gap-2 text-sm font-medium text-foreground">
          <Info className="mt-0.5 size-4 shrink-0 text-teal-strong" aria-hidden="true" />
          {WORKERS_NEVER_PAY}
        </p>
      </section>

      <QuoteOutcome view={view} timeZone={timeZone} />
    </article>
  );
}

/** Accepted or declined: who, when and how (text + icon, never colour only). */
export function QuoteOutcome({ view, timeZone }: { view: QuoteView; timeZone: string }) {
  if (view.status === "accepted" && view.acceptedAt) {
    return (
      <p className="flex items-start gap-2 rounded-lg bg-success-soft p-3 text-sm text-success-strong" data-testid="quote-accepted">
        <BadgeCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          Accepted by {view.acceptedName}
          {view.acceptedDesignation ? ` (${view.acceptedDesignation})` : ""} on <DateText value={view.acceptedAt} mode="datetime" timeZone={timeZone} />
          {view.acceptedVia === "portal" ? " in the Employer Portal." : " on the private link, confirmed with an emailed code."}
        </span>
      </p>
    );
  }
  if (view.status === "declined" && view.declinedAt) {
    return (
      <p className="flex items-start gap-2 rounded-lg bg-surface-subtle p-3 text-sm text-foreground" data-testid="quote-declined">
        <CircleSlash className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          Declined on <DateText value={view.declinedAt} timeZone={timeZone} />
          {view.declineReason ? `. Reason: ${view.declineReason}` : "."}
        </span>
      </p>
    );
  }
  return null;
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd className="text-foreground">{children}</dd>
    </div>
  );
}
