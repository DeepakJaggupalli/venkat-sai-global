"use client";

import { Info } from "lucide-react";
import { useState } from "react";

import { formatLabel } from "@/components/messages/labels";
import { AnswerChoice } from "@/components/public/offer-check/answer-choice";
import { FormField } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format";
import { formatRateInr, GULF_CURRENCIES, parseAmountInput } from "@/modules/offer-check/rules";
import type { GulfCurrency } from "@/modules/offer-check/types";
import { parseGoalInput, parseMonthsInput, planSavings, SAVINGS_COST_KEYS, type SavingsCostKey } from "@/modules/worker-money/savings";
import type { PlannerRate, SavingsPlannerLabels } from "@/modules/worker-money/types";

import { SavingsResult } from "./savings-result";

type MoneyField = "salary" | "sentHome" | SavingsCostKey;
const EMPTY_COSTS = Object.fromEntries(SAVINGS_COST_KEYS.map((k) => [k, ""])) as Record<SavingsCostKey, string>;
const INPUT = "h-12 max-w-xs text-base";

/**
 * Savings planner: a Gulf salary, monthly costs and money sent home give the saving per month, over the planned
 * months and the months to a goal. All amounts stay in the one chosen currency; rupee figures are "about" at the rate
 * our office set (with its date), and only when one is set. Kept in React memory only: nothing is stored or sent.
 */
export function SavingsPlanner({ rates, labels, intlLocale }: { rates: readonly PlannerRate[]; labels: SavingsPlannerLabels; intlLocale: string }) {
  const currencies: readonly GulfCurrency[] = rates.length > 0 ? rates.map((r) => r.currency) : GULF_CURRENCIES;
  const [currency, setCurrency] = useState<GulfCurrency>(currencies[0] ?? "AED");
  const [money, setMoney] = useState<Record<MoneyField, string>>({ salary: "", sentHome: "", ...EMPTY_COSTS });
  const [goal, setGoal] = useState("");
  const [months, setMonths] = useState("");

  const rate = rates.find((r) => r.currency === currency) ?? null;
  const goalCurrency = rate ? "INR" : currency;
  const parse = (field: MoneyField) => (money[field].trim() ? parseAmountInput(money[field], currency) : 0);
  const parsed = Object.fromEntries((["salary", "sentHome", ...SAVINGS_COST_KEYS] as MoneyField[]).map((f) => [f, parse(f)])) as Record<MoneyField, number | null>;
  const goalMinor = goal.trim() ? parseGoalInput(goal, goalCurrency) : null;
  const monthsValue = months.trim() ? parseMonthsInput(months) : null;
  const invalid = {
    ...(Object.fromEntries(Object.entries(parsed).map(([f, v]) => [f, v === null])) as Record<MoneyField, boolean>),
    goal: Boolean(goal.trim()) && goalMinor === null,
    months: Boolean(months.trim()) && monthsValue === null,
  };
  const hasErrors = Object.values(invalid).some(Boolean);
  const salaryMinor = parsed.salary ?? 0;

  const plan =
    !hasErrors && salaryMinor > 0
      ? planSavings({
          currency,
          salaryMinor,
          costsMinor: Object.fromEntries(SAVINGS_COST_KEYS.map((k) => [k, parsed[k] ?? 0])) as Record<SavingsCostKey, number>,
          sentHomeMinor: parsed.sentHome ?? 0,
          months: monthsValue,
          goal: goalMinor !== null ? { minor: goalMinor, currency: goalCurrency } : null,
          rateE4: rate?.rateE4 ?? null,
        })
      : null;

  const perMonth = formatLabel(labels.perMonth, { currency });
  const field = (name: MoneyField, label: string, hint: string) => (
    <FormField key={name} label={label} name={name} hint={hint} optional={name !== "salary"} required={name === "salary"} labels={{ optional: labels.optional }} errors={invalid[name] ? [labels.invalidAmount] : undefined}>
      <Input inputMode="decimal" autoComplete="off" value={money[name]} onChange={(e) => setMoney((m) => ({ ...m, [name]: e.target.value }))} maxLength={12} className={INPUT} data-testid={`savings-${name}`} />
    </FormField>
  );

  return (
    <form className="space-y-6 rounded-3xl border border-border bg-white p-5 sm:p-8" aria-labelledby="savings-form-title" noValidate onSubmit={(e) => e.preventDefault()} data-testid="savings-planner">
      <h2 id="savings-form-title" className="font-heading text-xl font-semibold text-foreground">
        {labels.formTitle}
      </h2>
      <AnswerChoice name="currency" legend={labels.currency} options={currencies.map((c) => ({ value: c, label: c }))} value={currency} onChange={setCurrency} testId="savings-currency" />
      {rate ? (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground" data-testid="savings-rate">
            {formatLabel(labels.rate, { currency, rate: formatRateInr(rate.rateE4, intlLocale), date: formatDate(rate.setAt, { locale: intlLocale, timeZone: "Asia/Kolkata" }) })}
          </p>
          {rate.old ? <p className="rounded-xl border border-warning/50 bg-warning-soft p-3 text-sm text-warning-strong">{labels.oldRate}</p> : null}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="savings-no-rate">
          {labels.noRate}
        </p>
      )}

      {field("salary", labels.salary, `${perMonth}. ${labels.salaryHint}`)}

      <fieldset className="space-y-4">
        <legend className="text-base font-semibold text-foreground">{labels.costsLegend}</legend>
        <p className="text-sm text-muted-foreground">{labels.costsHint}</p>
        <div className="grid gap-4 sm:grid-cols-2">{SAVINGS_COST_KEYS.map((key) => field(key, labels.costs[key], perMonth))}</div>
      </fieldset>

      {field("sentHome", labels.sentHome, `${perMonth}. ${labels.sentHomeHint}`)}

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={labels.goal} name="goal" optional labels={{ optional: labels.optional }} hint={formatLabel(rate ? labels.goalHintInr : labels.goalHintGulf, { currency })} errors={invalid.goal ? [labels.invalidGoal] : undefined}>
          <Input inputMode="decimal" autoComplete="off" value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={14} className={INPUT} data-testid="savings-goal" />
        </FormField>
        <FormField label={labels.months} name="months" optional labels={{ optional: labels.optional }} hint={labels.monthsHint} errors={invalid.months ? [labels.invalidMonths] : undefined}>
          <Input inputMode="numeric" autoComplete="off" value={months} onChange={(e) => setMonths(e.target.value)} maxLength={3} className={INPUT} data-testid="savings-months" />
        </FormField>
      </div>

      <div aria-live="polite" data-testid="savings-result">
        {hasErrors ? (
          <p className="rounded-xl bg-danger-soft p-4 text-sm font-medium text-danger-strong">{labels.errorsFound}</p>
        ) : plan ? (
          <SavingsResult plan={plan} currency={currency} months={monthsValue} goalSet={goalMinor !== null} rate={rate} labels={labels} intlLocale={intlLocale} />
        ) : (
          <p className="rounded-xl bg-surface-subtle p-4 text-sm text-muted-foreground">{labels.empty}</p>
        )}
      </div>

      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {labels.disclaimer}
      </p>
    </form>
  );
}
