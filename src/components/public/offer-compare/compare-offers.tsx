"use client";

import { Info } from "lucide-react";
import { useState } from "react";

import { formatLabel } from "@/components/messages/labels";
import { WhatsAppIcon } from "@/components/public/contact-links";
import { CONTACT_BUTTON_STYLES } from "@/components/public/requirements/contact-buttons";
import { GULF_CURRENCIES } from "@/modules/offer-check/rules";
import { amountWithCode, compareShareText, emptyOffer, FACT_KEYS, OFFER_SIDES, readOffer, type OfferForm, type OfferSide } from "@/modules/offer-compare/rules";
import type { CompareCountry, CompareOffersLabels, CompareRate } from "@/modules/offer-compare/types";
import { whatsappShareHref } from "@/modules/recruitment-posters/share";

import { CompareTable } from "./compare-table";
import { OfferColumn } from "./offer-column";

type CompareOffersProps = {
  labels: CompareOffersLabels;
  countries: readonly CompareCountry[];
  /** Office rates with their "old" flag; empty while the rupee switch is off or no rate is set. */
  rates: readonly CompareRate[];
  /** The offer checker in the page language, or null while its switch is off. */
  checkHref: string | null;
  intlLocale: string;
};

/**
 * Compare two job offers: two columns of the same fields, worked out with the offer checker's money rules, and a
 * side-by-side table. Everything stays in React memory (no URL state, no storage, nothing sent);
 * data-analytics-ignore keeps the fields out of analytics. The WhatsApp text is built here, in the page language, with
 * amounts and currency codes only: no offer names.
 */
export function CompareOffers({ labels, countries, rates, checkHref, intlLocale }: CompareOffersProps) {
  const [forms, setForms] = useState<Record<OfferSide, OfferForm>>(() => ({ a: emptyOffer(GULF_CURRENCIES[0]), b: emptyOffer(GULF_CURRENCIES[0]) }));
  const read = { a: readOffer(forms.a), b: readOffer(forms.b) };
  const figures = { a: read.a.figures, b: read.b.figures };
  const hasErrors = read.a.errors.length > 0 || read.b.errors.length > 0;
  // The table shows as soon as one offer has its basic pay, so the worker can fill the second one while reading it.
  const ready = !hasErrors && OFFER_SIDES.some((side) => (figures[side]?.takeHomeMinor ?? null) !== null);
  const r = labels.result;

  const summary = OFFER_SIDES.flatMap((side) => {
    const f = figures[side];
    if (!f || f.takeHomeMinor === null) return [];
    const country = countries.find((c) => c.value === forms[side].country)?.label;
    const head = country ? `${labels.offer[side]} (${country})` : labels.offer[side];
    const lines = [`${head}: ${r.takeHome} ${formatLabel(r.perMonth, { amount: amountWithCode(f.takeHomeMinor, f.currency, intlLocale) })}`];
    if (f.contractTotalMinor !== null && f.months !== null) {
      lines.push(`${r.contractTotal}: ${amountWithCode(f.contractTotalMinor, f.currency, intlLocale)} (${formatLabel(r.contractMonths, { months: f.months })})`);
    }
    const notWritten = FACT_KEYS.filter((key) => forms[side].facts[key] === "not_written").map((key) => labels.facts[key]);
    if (notWritten.length) lines.push(`${labels.answers.not_written}: ${notWritten.join(", ")}`);
    return lines;
  });
  const shareHref = ready ? whatsappShareHref(compareShareText(labels.shareIntro, summary)) : null;

  return (
    <div className="space-y-8" data-analytics-ignore data-testid="compare-offers">
      <form className="space-y-6" aria-labelledby="compare-form-title" noValidate onSubmit={(e) => e.preventDefault()} data-print="hide">
        <div className="space-y-2">
          <h2 id="compare-form-title" className="font-heading text-2xl font-semibold text-foreground">
            {labels.formTitle}
          </h2>
          <p className="text-base text-muted-foreground">{labels.formIntro}</p>
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          {OFFER_SIDES.map((side) => (
            <OfferColumn
              key={side}
              side={side}
              form={forms[side]}
              errors={read[side].errors}
              onChange={(form) => setForms((current) => ({ ...current, [side]: form }))}
              countries={countries}
              labels={labels}
              checkHref={checkHref}
            />
          ))}
        </div>
      </form>

      <section aria-labelledby="compare-result-title" className="space-y-4 rounded-3xl border border-border bg-white p-5 sm:p-8" data-testid="compare-result">
        <h2 id="compare-result-title" className="font-heading text-2xl font-semibold text-foreground">
          {r.title}
        </h2>
        <p className="sr-only" aria-live="polite">
          {ready ? [r.updated, ...summary].join(" ") : ""}
        </p>
        {hasErrors ? (
          <p className="rounded-xl bg-danger-soft p-4 text-sm font-medium text-danger-strong">{labels.errorsFound}</p>
        ) : ready ? (
          <CompareTable forms={forms} figures={figures} countries={countries} rates={rates} labels={labels} intlLocale={intlLocale} />
        ) : (
          <p className="rounded-xl bg-surface-subtle p-4 text-sm text-muted-foreground">{r.empty}</p>
        )}
        {shareHref ? (
          <div className="flex flex-wrap gap-3" data-print="hide">
            <a href={shareHref} target="_blank" rel="noopener noreferrer" className={CONTACT_BUTTON_STYLES.whatsapp} data-testid="compare-share">
              <WhatsAppIcon className="text-green-strong" />
              <span>{labels.share}</span>
              <span className="sr-only">{labels.shareSr}</span>
            </a>
          </div>
        ) : null}
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {labels.notGenuine}
        </p>
      </section>
    </div>
  );
}
