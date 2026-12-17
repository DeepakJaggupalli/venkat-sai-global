"use client";

import { Info } from "lucide-react";
import { useState } from "react";

import { formatLabel } from "@/components/messages/labels";
import { AnswerChoice } from "@/components/public/offer-check/answer-choice";
import type { ConverterRate } from "@/components/public/offer-check/take-home-converter";
import { FormField } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format";
import { approxInrMinor, formatRateInr, parseAmountInput } from "@/modules/offer-check/rules";
import type { GulfCurrency } from "@/modules/offer-check/types";
import type { CurrencyConverterLabels } from "@/modules/worker-tools/types";

function rupees(inrMinor: number, intlLocale: string): string {
  return new Intl.NumberFormat(intlLocale, { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(inrMinor / 100);
}

/**
 * One amount in one Gulf currency as an approximate rupee figure at the rate our office set (offer checker rates),
 * with the rate's date and the bank-rate note. Only currencies with a rate are offered (the page shows this only
 * while at least one is set); nothing is stored or sent.
 */
export function CurrencyConverter({ rates, labels, intlLocale }: { rates: readonly [ConverterRate, ...ConverterRate[]]; labels: CurrencyConverterLabels; intlLocale: string }) {
  const [currency, setCurrency] = useState<GulfCurrency>(rates[0].currency);
  const [amount, setAmount] = useState("");
  const rate = rates.find((r) => r.currency === currency) ?? rates[0];
  const minor = amount.trim() ? parseAmountInput(amount, rate.currency) : null;
  const invalid = Boolean(amount.trim()) && minor === null;
  const inr = minor !== null ? approxInrMinor(minor, rate.currency, rate.rateE4) : null;
  const setOn = (iso: string) => formatDate(iso, { locale: intlLocale, timeZone: "Asia/Kolkata" });

  return (
    <div className="space-y-8">
      <div className="space-y-5 rounded-3xl border border-border bg-white p-5 sm:p-8" data-testid="currency-converter">
        <AnswerChoice
          name="currency"
          legend={labels.currency}
          options={rates.map((r) => ({ value: r.currency, label: r.currency }))}
          value={rate.currency}
          onChange={setCurrency}
          testId="currency-choice"
        />
        <FormField label={labels.amount} name="amount" hint={formatLabel(labels.amountHint, { currency: rate.currency })} errors={invalid ? [labels.invalid] : undefined}>
          <Input inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} maxLength={12} className="h-12 max-w-xs text-base" data-testid="currency-amount" />
        </FormField>
        <p className="text-sm text-muted-foreground" data-testid="currency-rate">
          {formatLabel(labels.rate, { currency: rate.currency, rate: formatRateInr(rate.rateE4, intlLocale), date: setOn(rate.setAt) })}
        </p>
        {rate.old ? (
          <p className="rounded-xl border border-warning/50 bg-warning-soft p-3 text-sm text-warning-strong" data-testid="currency-old-rate">
            {labels.oldRate}
          </p>
        ) : null}
        <div aria-live="polite" data-testid="currency-result">
          {inr !== null && minor !== null && minor > 0 ? (
            <div className="space-y-1 rounded-xl bg-surface-subtle p-4">
              <p className="text-sm text-muted-foreground">{labels.resultLabel}</p>
              <p className="font-heading text-2xl font-semibold text-foreground" data-testid="currency-inr">
                {inr === 0 ? labels.small : formatLabel(labels.result, { amount: rupees(inr, intlLocale) })}
              </p>
              <p className="text-sm text-muted-foreground">{labels.rounded}</p>
            </div>
          ) : null}
        </div>
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {labels.disclaimer}
        </p>
      </div>

      <section aria-labelledby="currency-rates-title" className="space-y-3" data-testid="currency-rates">
        <h2 id="currency-rates-title" className="font-heading text-xl font-semibold text-foreground">
          {labels.tableTitle}
        </h2>
        <div className="overflow-x-auto rounded-2xl border border-border bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-subtle text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">
                  {labels.tableCurrency}
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  {labels.tableRate}
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  {labels.tableSetOn}
                </th>
              </tr>
            </thead>
            <tbody>
              {rates.map((r) => (
                <tr key={r.currency} className="border-t border-border">
                  <th scope="row" className="px-4 py-3 font-semibold text-foreground">
                    1 {r.currency}
                  </th>
                  <td className="px-4 py-3 text-foreground">{formatRateInr(r.rateE4, intlLocale)}</td>
                  <td className="px-4 py-3 text-muted-foreground">{setOn(r.setAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
