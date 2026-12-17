"use client";

import { FileSearch } from "lucide-react";
import Link from "next/link";

import { formatLabel } from "@/components/messages/labels";
import { AnswerChoice } from "@/components/public/offer-check/answer-choice";
import { FormField } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import { GULF_CURRENCIES } from "@/modules/offer-check/rules";
import type { GulfCurrency } from "@/modules/offer-check/types";
import { ALLOWANCE_KEYS, FACT_KEYS, NUMBER_BOUNDS, OFFER_LABEL_MAX, TRI_ANSWERS, type AllowanceKey, type NumberField, type OfferField, type OfferForm, type OfferSide } from "@/modules/offer-compare/rules";
import type { CompareCountry, CompareOffersLabels } from "@/modules/offer-compare/types";

const INPUT = "h-12 text-base";
const SELECT =
  "h-12 w-full rounded-md border border-input bg-white px-3 text-base shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none";
const LINK = "inline-flex items-center gap-1.5 font-medium text-teal-strong underline-offset-4 hover:underline";
const NUMBER_FIELDS = Object.keys(NUMBER_BOUNDS) as NumberField[];

type OfferColumnProps = {
  side: OfferSide;
  form: OfferForm;
  errors: readonly OfferField[];
  onChange: (form: OfferForm) => void;
  countries: readonly CompareCountry[];
  labels: CompareOffersLabels;
  /** The offer checker in the page language, or null while its switch is off. */
  checkHref: string | null;
};

/**
 * One offer of the compare form: a name, country and currency, the monthly money in that currency, the hours and
 * contract numbers and the yes / no / not written questions. Every control is labelled; errors are announced by
 * FormField (aria-invalid + aria-describedby). Field names carry the side so the two columns never clash.
 */
export function OfferColumn({ side, form, errors, onChange, countries, labels, checkHref }: OfferColumnProps) {
  const set = (patch: Partial<OfferForm>) => onChange({ ...form, ...patch });
  const invalid = (field: OfferField) => errors.includes(field);
  const optional = { optional: labels.optional };
  const money = (field: "basic" | "costs" | AllowanceKey, label: string, value: string, update: (value: string) => void, hint?: string) => (
    <FormField
      key={field}
      label={label}
      name={`${side}-${field}`}
      hint={hint}
      required={field === "basic"}
      optional={field !== "basic"}
      labels={optional}
      errors={invalid(field) ? [labels.invalidAmount] : undefined}
    >
      <Input inputMode="decimal" autoComplete="off" value={value} onChange={(e) => update(e.target.value)} maxLength={12} className={INPUT} data-testid={`compare-${side}-${field}`} />
    </FormField>
  );

  return (
    <fieldset className="min-w-0 space-y-5 rounded-3xl border border-border bg-white p-5 sm:p-6" data-testid={`compare-offer-${side}`}>
      <legend className="px-2 font-heading text-xl font-semibold text-foreground">{labels.offer[side]}</legend>

      <FormField label={labels.name} name={`${side}-name`} hint={labels.nameHint} optional labels={optional}>
        <Input autoComplete="off" value={form.label} onChange={(e) => set({ label: e.target.value.slice(0, OFFER_LABEL_MAX) })} maxLength={OFFER_LABEL_MAX} className={INPUT} />
      </FormField>

      <FormField label={labels.country} name={`${side}-country`} optional labels={optional}>
        <select value={form.country} onChange={(e) => set({ country: e.target.value })} className={SELECT} data-testid={`compare-${side}-country`}>
          <option value="">{labels.countryNone}</option>
          {countries.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </FormField>

      <AnswerChoice<GulfCurrency>
        name={`${side}-currency`}
        legend={labels.currency}
        hint={formatLabel(labels.currencyHint, { currency: form.currency })}
        options={GULF_CURRENCIES.map((c) => ({ value: c, label: c }))}
        value={form.currency}
        onChange={(currency) => set({ currency })}
        testId={`compare-${side}-currency`}
      />

      {money("basic", labels.basic, form.basic, (basic) => set({ basic }))}

      <fieldset className="space-y-4">
        <legend className="text-base font-semibold text-foreground">{labels.allowancesLegend}</legend>
        <p className="text-sm text-muted-foreground">{labels.allowancesHint}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {ALLOWANCE_KEYS.map((key) => money(key, labels.allowances[key], form.allowances[key], (value) => set({ allowances: { ...form.allowances, [key]: value } })))}
        </div>
      </fieldset>

      {money("costs", labels.costs, form.costs, (costs) => set({ costs }), labels.costsHint)}

      <div className="grid gap-4 sm:grid-cols-2">
        {NUMBER_FIELDS.map((field) => (
          <FormField
            key={field}
            label={labels.numbers[field]}
            name={`${side}-${field}`}
            hint={labels.numberHints[field]}
            optional
            labels={optional}
            errors={invalid(field) ? [labels.invalidNumbers[field]] : undefined}
          >
            <Input
              inputMode={field === "hours" ? "decimal" : "numeric"}
              autoComplete="off"
              value={form[field]}
              onChange={(e) => onChange({ ...form, [field]: e.target.value })}
              maxLength={4}
              className={INPUT}
              data-testid={`compare-${side}-${field}`}
            />
          </FormField>
        ))}
      </div>

      <div>
        {FACT_KEYS.map((key) => (
          <AnswerChoice
            key={key}
            name={`${side}-${key}`}
            legend={labels.facts[key]}
            options={TRI_ANSWERS.map((value) => ({ value, label: labels.answers[value] }))}
            value={form.facts[key]}
            onChange={(value) => set({ facts: { ...form.facts, [key]: value } })}
          />
        ))}
      </div>

      {checkHref ? (
        <p className="text-sm">
          <Link href={checkHref} className={LINK} data-testid={`compare-${side}-check`}>
            <FileSearch aria-hidden="true" className="size-4" />
            {labels.checkLink}
          </Link>
        </p>
      ) : null}
    </fieldset>
  );
}
