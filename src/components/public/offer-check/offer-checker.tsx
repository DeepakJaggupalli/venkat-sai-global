"use client";

import { useMemo, useState } from "react";

import type { Locale } from "@/i18n/config";
import { formatMoney } from "@/lib/format";
import { assessOffer, minorToAmountInput, offerSummaryText } from "@/modules/offer-check/rules";
import type { OfferAnswers, OfferCheckerLabels } from "@/modules/offer-check/types";

import { CheckerResults, type ResolvedLinks } from "./checker-results";
import { FlagsFieldset } from "./flags-fieldset";
import { ItemsFieldset } from "./items-fieldset";
import { SendToOfficeForm } from "./send-to-office-form";
import { computeTakeHome, TakeHomeConverter, type ConverterRate, type ConverterValues } from "./take-home-converter";

/**
 * The offer checker island. Answers and converter amounts live in React memory only: no URL state, no storage, no
 * cookies (many workers share a phone), and data-analytics-ignore keeps clicks and fields out of analytics. Printing or
 * "Send to our office" are the only ways the result leaves the page.
 */
export function OfferChecker({
  labels,
  links,
  rates,
  locale,
  intlLocale,
  signedIn,
}: {
  labels: OfferCheckerLabels;
  links: ResolvedLinks;
  rates: readonly ConverterRate[];
  locale: Locale;
  intlLocale: string;
  signedIn: boolean;
}) {
  const [answers, setAnswers] = useState<OfferAnswers>({ items: {}, flags: {} });
  const [amounts, setAmounts] = useState<ConverterValues | null>(() => (rates[0] ? { currency: rates[0].currency, basic: "", allowances: "", costs: "" } : null));
  const assessment = useMemo(() => assessOffer(answers), [answers]);
  const outcome = useMemo(() => (amounts ? computeTakeHome(amounts, rates.find((r) => r.currency === amounts.currency)) : null), [amounts, rates]);
  const takeHomeResult = outcome?.result && !outcome.result.negative ? outcome.result : null;
  const salary = takeHomeResult ? { amount: minorToAmountInput(takeHomeResult.totalMinor, takeHomeResult.currency), currency: takeHomeResult.currency } : null;
  const summary = offerSummaryText(assessment, { takeHome: takeHomeResult ? formatMoney(takeHomeResult.totalMinor, takeHomeResult.currency) : null });

  return (
    <div className="min-w-0 space-y-8" data-analytics-ignore data-testid="offer-checker">
      <ItemsFieldset labels={labels.items} answers={answers.items} onAnswer={(key, answer) => setAnswers((a) => ({ ...a, items: { ...a.items, [key]: answer } }))} />
      <FlagsFieldset labels={labels.flags} answers={answers.flags} onAnswer={(key, answer) => setAnswers((a) => ({ ...a, flags: { ...a.flags, [key]: answer } }))} />
      <CheckerResults assessment={assessment} labels={labels} links={links} />
      {amounts && outcome && rates.length ? (
        <TakeHomeConverter rates={rates} labels={labels.converter} intlLocale={intlLocale} values={amounts} outcome={outcome} onChange={setAmounts} />
      ) : null}
      <SendToOfficeForm labels={labels.send} locale={locale} signedIn={signedIn} answers={answers} salary={salary} summary={summary} />
    </div>
  );
}
