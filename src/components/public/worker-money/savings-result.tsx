"use client";

import { AlertTriangle } from "lucide-react";

import { formatLabel } from "@/components/messages/labels";
import { formatMoney } from "@/lib/format";
import type { GulfCurrency } from "@/modules/offer-check/types";
import { splitMonths, type SavingsPlan } from "@/modules/worker-money/savings";
import type { PlannerRate, SavingsPlannerLabels } from "@/modules/worker-money/types";

function rupees(inrMinor: number, intlLocale: string): string {
  return new Intl.NumberFormat(intlLocale, { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(inrMinor / 100);
}

/**
 * The planner's result: every figure in the salary currency, each rupee figure on its own line as "about" (never
 * added to a Gulf amount). Rendered inside the planner's polite live region.
 */
export function SavingsResult({
  plan,
  currency,
  months,
  goalSet,
  rate,
  labels,
  intlLocale,
}: {
  plan: SavingsPlan;
  currency: GulfCurrency;
  months: number | null;
  goalSet: boolean;
  rate: PlannerRate | null;
  labels: SavingsPlannerLabels;
  intlLocale: string;
}) {
  const gulf = (minor: number) => formatMoney(minor, currency, intlLocale);
  const about = (inrMinor: number | null | undefined) =>
    inrMinor !== null && inrMinor !== undefined && inrMinor > 0 ? <span className="block text-sm font-normal text-muted-foreground">{formatLabel(labels.about, { amount: rupees(inrMinor, intlLocale) })}</span> : null;

  const rows: { key: string; label: string; value: string; inr?: number | null }[] = [
    { key: "costs", label: labels.costsTotal, value: gulf(plan.costsMinor) },
    { key: "saving", label: labels.saving, value: gulf(Math.max(plan.savingMinor, 0)), inr: plan.inr?.savingMinor },
    ...(plan.sentHomeMinor > 0 ? [{ key: "sent", label: labels.sentHomeResult, value: gulf(plan.sentHomeMinor), inr: plan.inr?.sentHomeMinor }] : []),
    ...(months !== null && plan.savedOverMonthsMinor !== null
      ? [{ key: "savedOver", label: formatLabel(labels.savedOver, { months }), value: gulf(plan.savedOverMonthsMinor), inr: plan.inr?.savedOverMonthsMinor }]
      : []),
    ...(months !== null && plan.sentOverMonthsMinor !== null
      ? [{ key: "sentOver", label: formatLabel(labels.sentOver, { months }), value: gulf(plan.sentOverMonthsMinor), inr: plan.inr?.sentOverMonthsMinor }]
      : []),
  ];
  const goal = plan.monthsToGoal;
  const span = typeof goal === "number" ? splitMonths(goal) : null;

  return (
    <div className="space-y-4 rounded-xl bg-surface-subtle p-4 sm:p-5">
      <h3 className="font-heading text-lg font-semibold text-foreground">{labels.resultTitle}</h3>
      {plan.overspent ? (
        <p className="flex items-start gap-2 rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm font-medium text-danger-strong" data-testid="savings-overspent">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {formatLabel(labels.overspent, { amount: gulf(-plan.savingMinor) })}
        </p>
      ) : null}
      <dl className="divide-y divide-border">
        {rows.map((row) => (
          <div key={row.key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
            <dt className="text-sm text-muted-foreground">{row.label}</dt>
            <dd className="text-right font-heading text-lg font-semibold text-foreground">
              {row.value}
              {about(row.inr)}
            </dd>
          </div>
        ))}
      </dl>
      {goalSet ? (
        <p className="font-medium text-foreground" data-testid="savings-goal-result">
          {goal === "never" || goal === null
            ? labels.goalNever
            : span && span.years > 0
              ? formatLabel(labels.goalYearsMonths, { months: goal, years: span.years, rest: span.months })
              : formatLabel(labels.goalMonths, { months: goal })}
        </p>
      ) : null}
      {rate ? (
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>{labels.rounded}</li>
          <li>{labels.notAdded}</li>
        </ul>
      ) : null}
    </div>
  );
}
