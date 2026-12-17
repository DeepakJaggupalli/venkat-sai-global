import type { PublicRate } from "@/modules/offer-check/types";

import type { AllowanceKey, FactKey, NumberField, OfferSide, TriAnswer } from "./rules";

/** Types of "Compare two job offers" (client-safe). */

/** An office exchange rate with its "old rate" flag, worked out on the server (isRateOld). */
export type CompareRate = PublicRate & { old: boolean };

/** A country choice for an offer (code and the taxonomy name). */
export type CompareCountry = { value: string; label: string };

/** Label props of the compare island, built on the server from the worker-compare namespace (i18n.ts). */
export type CompareOffersLabels = {
  offer: Record<OfferSide, string>;
  formTitle: string;
  formIntro: string;
  name: string;
  nameHint: string;
  country: string;
  countryNone: string;
  currency: string;
  /** "Type every amount of this offer in {currency}, each month." */
  currencyHint: string;
  basic: string;
  allowancesLegend: string;
  allowancesHint: string;
  allowances: Record<AllowanceKey, string>;
  costs: string;
  costsHint: string;
  numbers: Record<NumberField, string>;
  numberHints: Record<NumberField, string>;
  facts: Record<FactKey, string>;
  answers: Record<TriAnswer, string>;
  optional: string;
  /** "Enter an amount from 0 to {max}." (filled on the server). */
  invalidAmount: string;
  invalidNumbers: Record<NumberField, string>;
  errorsFound: string;
  result: CompareResultLabels;
  checkLink: string;
  share: string;
  shareSr: string;
  /** First line of the WhatsApp text. */
  shareIntro: string;
  notGenuine: string;
};

export type CompareResultLabels = {
  title: string;
  empty: string;
  /** Screen-reader announcement after a change. */
  updated: string;
  caption: string;
  rowHeader: string;
  takeHome: string;
  /** "{amount} a month" */
  perMonth: string;
  perHour: string;
  /** "About {amount} an hour" */
  perHourValue: string;
  perHourNote: string;
  weekHours: string;
  contractTotal: string;
  /** "Contract months: {months}" */
  contractMonths: string;
  leave: string;
  country: string;
  currency: string;
  notGiven: string;
  higher: string;
  moreLeave: string;
  same: string;
  negative: string;
  differentCurrencies: string;
  askEmployer: string;
  rupees: CompareRupeeLabels;
};

export type CompareRupeeLabels = {
  rowHeader: string;
  /** "About {amount} a month at the office rate of {date}" */
  about: string;
  /** "1 {currency} = {rate}, set by our office on {date}" (offer checker text) */
  rate: string;
  oldRate: string;
  noRate: string;
  notAdded: string;
  disclaimer: string;
};
