"use client";

import { AlertTriangle, ArrowUp, Check, Equal, X } from "lucide-react";
import type { ReactNode } from "react";

import { formatLabel } from "@/components/messages/labels";
import { formatDate, formatMoney } from "@/lib/format";
import { approxInrMinor, formatRateInr } from "@/modules/offer-check/rules";
import { FACT_KEYS, formatTenths, higherOf, OFFER_SIDES, sameCurrency, type OfferFigures, type OfferForm, type OfferSide, type RowMark, type TriAnswer } from "@/modules/offer-compare/rules";
import type { CompareCountry, CompareOffersLabels, CompareRate } from "@/modules/offer-compare/types";

type Figures = Record<OfferSide, OfferFigures | null>;
type Forms = Record<OfferSide, OfferForm>;

const TH_ROW = "py-3 pr-4 text-left align-top text-sm font-semibold text-foreground";
const TD = "py-3 pr-4 align-top text-sm text-foreground";

function rupees(inrMinor: number, intlLocale: string): string {
  return new Intl.NumberFormat(intlLocale, { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(inrMinor / 100);
}

/** "Higher" / "Same" next to a value: text and an icon, never colour alone. */
function Mark({ mark, side, label, same }: { mark: RowMark; side: OfferSide; label: string; same: string }) {
  if (mark === "same") {
    return (
      <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
        <Equal aria-hidden="true" className="size-3.5" />
        {same}
      </span>
    );
  }
  if (mark !== side) return null;
  return (
    <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-success-strong" data-testid={`compare-mark-${side}`}>
      <ArrowUp aria-hidden="true" className="size-3.5" />
      {label}
    </span>
  );
}

function Answer({ answer, labels }: { answer: TriAnswer | undefined; labels: CompareOffersLabels }) {
  if (!answer) return <span className="text-muted-foreground">{labels.result.notGiven}</span>;
  if (answer === "not_written") {
    return (
      <span className="block">
        <span className="flex items-center gap-1 font-medium text-warning-strong">
          <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
          {labels.answers.not_written}
        </span>
        <span className="mt-1 block text-xs text-muted-foreground">{labels.result.askEmployer}</span>
      </span>
    );
  }
  const Icon = answer === "yes" ? Check : X;
  return (
    <span className="flex items-center gap-1">
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {labels.answers[answer]}
    </span>
  );
}

/**
 * The side-by-side result as a real table (column and row header cells). Money stays in each offer's own currency;
 * "Higher" marks appear on money rows only when both offers use the same currency. Rupee figures (only when the
 * page passes rates) are separate "about" estimates per offer at the dated office rate, never added or ranked.
 */
export function CompareTable({
  forms,
  figures,
  countries,
  rates,
  labels,
  intlLocale,
}: {
  forms: Forms;
  figures: Figures;
  countries: readonly CompareCountry[];
  rates: readonly CompareRate[];
  labels: CompareOffersLabels;
  intlLocale: string;
}) {
  const r = labels.result;
  const money = sameCurrency(figures.a, figures.b);
  const value = (side: OfferSide, pick: (f: OfferFigures) => number | null) => {
    const f = figures[side];
    return f ? pick(f) : null;
  };
  const mark = (pick: (f: OfferFigures) => number | null, sameUnit: boolean) => higherOf(value("a", pick), value("b", pick), sameUnit);
  const amount = (side: OfferSide, minor: number | null) => (minor === null ? null : formatMoney(minor, forms[side].currency, intlLocale));
  const empty = <span className="text-muted-foreground">{r.notGiven}</span>;

  const rows: { key: string; header: string; cell: (side: OfferSide) => ReactNode }[] = [
    { key: "country", header: r.country, cell: (side) => countries.find((c) => c.value === forms[side].country)?.label ?? empty },
    { key: "currency", header: r.currency, cell: (side) => forms[side].currency },
    {
      key: "takeHome",
      header: r.takeHome,
      cell: (side) => {
        const text = amount(side, value(side, (f) => f.takeHomeMinor));
        if (!text) return empty;
        return (
          <>
            <span className="font-semibold">{formatLabel(r.perMonth, { amount: text })}</span>
            {figures[side]?.negative ? <span className="mt-1 block text-xs font-medium text-danger-strong">{r.negative}</span> : null}
            <Mark mark={mark((f) => f.takeHomeMinor, money)} side={side} label={r.higher} same={r.same} />
          </>
        );
      },
    },
    {
      key: "perHour",
      header: r.perHour,
      cell: (side) => {
        const text = amount(side, value(side, (f) => f.perHourMinor));
        if (!text) return empty;
        return (
          <>
            {formatLabel(r.perHourValue, { amount: text })}
            <Mark mark={mark((f) => f.perHourMinor, money)} side={side} label={r.higher} same={r.same} />
          </>
        );
      },
    },
    {
      key: "weekHours",
      header: r.weekHours,
      cell: (side) => {
        const tenths = value(side, (f) => f.weekTenths);
        return tenths ? formatTenths(tenths, intlLocale) : empty;
      },
    },
    {
      key: "contractTotal",
      header: r.contractTotal,
      cell: (side) => {
        const f = figures[side];
        const text = amount(side, f?.contractTotalMinor ?? null);
        if (!f || !text || f.months === null) return empty;
        return (
          <>
            {text}
            <span className="mt-1 block text-xs text-muted-foreground">{formatLabel(r.contractMonths, { months: f.months })}</span>
          </>
        );
      },
    },
    {
      key: "leave",
      header: r.leave,
      cell: (side) => {
        const days = value(side, (f) => f.leaveDays);
        if (days === null) return empty;
        return (
          <>
            {days}
            <Mark mark={mark((f) => f.leaveDays, true)} side={side} label={r.moreLeave} same={r.same} />
          </>
        );
      },
    },
  ];

  if (rates.length) {
    rows.push({
      key: "rupees",
      header: r.rupees.rowHeader,
      cell: (side) => {
        const f = figures[side];
        const rate = rates.find((x) => x.currency === forms[side].currency);
        if (!rate) return <span className="text-muted-foreground">{formatLabel(r.rupees.noRate, { currency: forms[side].currency })}</span>;
        const inr = f && f.takeHomeMinor !== null && !f.negative ? approxInrMinor(f.takeHomeMinor, f.currency, rate.rateE4) : null;
        if (inr === null) return empty;
        return (
          <>
            {formatLabel(r.rupees.about, { amount: rupees(inr, intlLocale), date: formatDate(rate.setAt, { locale: intlLocale, timeZone: "Asia/Kolkata" }) })}
            {rate.old ? <span className="mt-1 block text-xs font-medium text-warning-strong">{r.rupees.oldRate}</span> : null}
          </>
        );
      },
    });
  }

  for (const key of FACT_KEYS) rows.push({ key, header: labels.facts[key], cell: (side) => <Answer answer={forms[side].facts[key]} labels={labels} /> });

  const header = (side: OfferSide) => {
    const name = forms[side].label.trim();
    return (
      <th key={side} scope="col" className="w-[38%] py-3 pr-4 text-left align-bottom text-sm font-semibold text-foreground">
        {labels.offer[side]}
        {name ? <span className="block font-normal break-words text-muted-foreground">{name}</span> : null}
      </th>
    );
  };

  return (
    <div className="space-y-3">
      {!money && value("a", (f) => f.takeHomeMinor) !== null && value("b", (f) => f.takeHomeMinor) !== null ? <p className="rounded-xl border border-border bg-surface-subtle p-3 text-sm text-foreground">{r.differentCurrencies}</p> : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] border-collapse" data-testid="compare-table">
          <caption className="sr-only">{r.caption}</caption>
          <thead className="border-b-2 border-border">
            <tr>
              <th scope="col" className="w-[24%] py-3 pr-4 text-left align-bottom text-sm font-semibold text-muted-foreground">
                {r.rowHeader}
              </th>
              {OFFER_SIDES.map(header)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b border-border last:border-b-0" data-testid={`compare-row-${row.key}`}>
                <th scope="row" className={TH_ROW}>
                  {row.header}
                </th>
                {OFFER_SIDES.map((side) => (
                  <td key={side} className={TD}>
                    {row.cell(side)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{r.perHourNote}</p>
      {rates.length ? (
        <div className="space-y-1 text-xs text-muted-foreground">
          <p>{r.rupees.notAdded}</p>
          {rates
            .filter((rate) => OFFER_SIDES.some((side) => forms[side].currency === rate.currency))
            .map((rate) => (
              <p key={rate.currency}>{formatLabel(r.rupees.rate, { currency: rate.currency, rate: formatRateInr(rate.rateE4, intlLocale), date: formatDate(rate.setAt, { locale: intlLocale, timeZone: "Asia/Kolkata" }) })}</p>
            ))}
          <p>{r.rupees.disclaimer}</p>
        </div>
      ) : null}
    </div>
  );
}
