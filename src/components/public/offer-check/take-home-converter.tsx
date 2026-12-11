"use client";

import { Info } from "lucide-react";

import { formatLabel } from "@/components/messages/labels";
import { FormField } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import { formatDate, formatMoney } from "@/lib/format";
import { approxInrMinor, formatRateInr, maxMonthlyMinor, parseAmountInput, takeHome } from "@/modules/offer-check/rules";
import type { ConverterLabels, GulfCurrency, PublicRate } from "@/modules/offer-check/types";

import { AnswerChoice } from "./answer-choice";

/** A usable rate with its "old" flag worked out on the server (so server and browser render the same). */
export type ConverterRate = PublicRate & { old: boolean };
export type ConverterValues = { currency: GulfCurrency; basic: string; allowances: string; costs: string };
type AmountField = "basic" | "allowances" | "costs";

export type TakeHomeOutcome = {
  invalid: AmountField[];
  /** The take-home is above the monthly limit the send form accepts (usually rupees typed by mistake). */
  tooLarge: boolean;
  /** Null until a valid basic salary is typed (or while a field is invalid or the take-home is too large). */
  result: { currency: GulfCurrency; totalMinor: number; negative: boolean; inrMinor: number | null } | null;
};

/** Basic + allowances - own costs in the chosen currency, and the rupee estimate at our office's rate. Pure. */
export function computeTakeHome(values: ConverterValues, rate: ConverterRate | undefined): TakeHomeOutcome {
  const parse = (raw: string) => (raw.trim() ? parseAmountInput(raw, values.currency) : 0);
  const amounts = { basic: parse(values.basic), allowances: parse(values.allowances), costs: parse(values.costs) };
  const invalid = (Object.keys(amounts) as AmountField[]).filter((k) => amounts[k] === null);
  if (invalid.length || !values.basic.trim() || !rate) return { invalid, tooLarge: false, result: null };
  const { totalMinor, negative } = takeHome({ basicMinor: amounts.basic!, allowancesMinor: amounts.allowances!, costsMinor: amounts.costs! });
  if (totalMinor > maxMonthlyMinor(values.currency)) return { invalid, tooLarge: true, result: null };
  return { invalid, tooLarge: false, result: { currency: values.currency, totalMinor, negative, inrMinor: negative ? null : approxInrMinor(totalMinor, values.currency, rate.rateE4) } };
}

function rupees(inrMinor: number, intlLocale: string): string {
  return new Intl.NumberFormat(intlLocale, { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(inrMinor / 100);
}

/**
 * Monthly take-home calculator: every amount in the one currency of the offer (never added across currencies), and a
 * labelled rupee estimate at the rate our office set, with its date, an old-rate note and the bank-rate disclaimer.
 * Shown only while at least one rate is set.
 */
export function TakeHomeConverter({
  rates,
  labels,
  intlLocale,
  values,
  outcome,
  onChange,
}: {
  rates: readonly ConverterRate[];
  labels: ConverterLabels;
  intlLocale: string;
  values: ConverterValues;
  outcome: TakeHomeOutcome;
  onChange: (values: ConverterValues) => void;
}) {
  const rate = rates.find((r) => r.currency === values.currency);
  const field = (name: AmountField, label: string, hint?: string) => (
    <FormField label={label} name={name} hint={hint} errors={outcome.invalid.includes(name) ? [labels.invalid] : undefined}>
      <Input
        inputMode="decimal"
        autoComplete="off"
        value={values[name]}
        onChange={(event) => onChange({ ...values, [name]: event.target.value })}
        maxLength={12}
        className="h-12 text-base"
        data-testid={`convert-${name}`}
      />
    </FormField>
  );
  const result = outcome.result;

  return (
    <section id="offer-convert" aria-labelledby="offer-convert-title" className="scroll-mt-24 space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-8" data-testid="offer-converter">
      <div className="space-y-2">
        <h2 id="offer-convert-title" className="font-heading text-xl font-semibold text-foreground sm:text-2xl">
          {labels.title}
        </h2>
        <p className="text-base leading-7 text-muted-foreground">{labels.intro}</p>
      </div>
      <AnswerChoice
        name="offer-convert-currency"
        legend={labels.currency}
        options={rates.map((r) => ({ value: r.currency, label: r.currency }))}
        value={values.currency}
        onChange={(currency) => onChange({ ...values, currency })}
        testId="convert-currency"
      />
      {rate ? (
        <p className="text-sm text-muted-foreground" data-testid="convert-rate">
          {formatLabel(labels.rate, { currency: rate.currency, rate: formatRateInr(rate.rateE4, intlLocale), date: formatDate(rate.setAt, { locale: intlLocale, timeZone: "Asia/Kolkata" }) })}
        </p>
      ) : null}
      {rate?.old ? (
        <p className="rounded-xl border border-warning/50 bg-warning-soft p-3 text-sm text-warning-strong" data-testid="convert-old-rate">
          {labels.oldRate}
        </p>
      ) : null}
      <p className="text-sm font-medium text-foreground">{formatLabel(labels.sameCurrency, { currency: values.currency })}</p>
      <div className="grid gap-4 sm:grid-cols-3">
        {field("basic", labels.basic)}
        {field("allowances", labels.allowances, labels.allowancesHint)}
        {field("costs", labels.costs, labels.costsHint)}
      </div>
      <div aria-live="polite" data-testid="convert-result">
        {result ? (
          <div className="space-y-1 rounded-xl bg-surface-subtle p-4">
            <p className="text-sm text-muted-foreground">{labels.totalLabel}</p>
            <p className="font-heading text-2xl font-semibold text-foreground" data-testid="convert-total">
              {formatLabel(labels.total, { amount: formatMoney(result.totalMinor, result.currency, intlLocale) })}
            </p>
            {result.negative ? (
              <p className="text-sm font-medium text-danger-strong">{labels.negative}</p>
            ) : result.inrMinor !== null ? (
              <p className="text-base text-foreground" data-testid="convert-inr">
                {formatLabel(labels.inr, { amount: rupees(result.inrMinor, intlLocale) })}
              </p>
            ) : null}
          </div>
        ) : outcome.tooLarge ? (
          <p className="rounded-xl border border-warning/50 bg-warning-soft p-3 text-sm text-warning-strong" data-testid="convert-too-large">
            {labels.tooLarge}
          </p>
        ) : null}
      </div>
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {labels.disclaimer}
      </p>
    </section>
  );
}
