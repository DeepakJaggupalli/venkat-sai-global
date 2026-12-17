import type { EcrFindingKey, EcrPassport, EcrPurpose, EcrSourceKey, EcrVerdict } from "./ecr";

/** Label props of the worker-tools client components, built on the server from the worker-tools namespace (i18n.ts). */

export type EcrCheckerLabels = {
  /** "Step {step} of {total}" */
  step: string;
  passport: { legend: string; hint: string; options: Record<EcrPassport, string> };
  destination: { legend: string; hint: string; other: string };
  purpose: { legend: string; hint: string; options: Record<EcrPurpose, string> };
  empty: string;
  resultTitle: string;
  verdict: Record<EcrVerdict, string>;
  /** Some contain `{country}`. */
  finding: Record<EcrFindingKey, string>;
  sourceLabel: string;
  sources: Record<EcrSourceKey, string>;
  external: string;
  restart: string;
  notAdvice: string;
};

/** A destination choice in the page language. */
export type EcrCountryOption = { slug: string; label: string; ecr: boolean };

export type CurrencyConverterLabels = {
  currency: string;
  amount: string;
  /** "Type the amount in {currency}" */
  amountHint: string;
  invalid: string;
  resultLabel: string;
  /** "About {amount}" */
  result: string;
  small: string;
  rounded: string;
  /** "1 {currency} = {rate}, set by our office on {date}" */
  rate: string;
  oldRate: string;
  disclaimer: string;
  tableTitle: string;
  tableCurrency: string;
  tableRate: string;
  tableSetOn: string;
};
