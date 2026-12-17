import type { PublicRate } from "@/modules/offer-check/types";

import type { PhotoCheckKey, PhotoCheckMode, PhotoCheckStatus, PhotoReason } from "./photo-rules";
import type { SavingsCostKey } from "./savings";

/** An office exchange rate with its "old rate" flag, worked out on the server (isRateOld). */
export type PlannerRate = PublicRate & { old: boolean };

/** Label props of the savings planner client components, built on the server from the worker-money namespace (i18n.ts). */
export type SavingsPlannerLabels = {
  formTitle: string;
  currency: string;
  /** Shown while our office has set no exchange rate: no rupee figures. */
  noRate: string;
  /** "Our office rate: 1 {currency} = {rate} (set on {date})" */
  rate: string;
  oldRate: string;
  salary: string;
  salaryHint: string;
  costsLegend: string;
  costsHint: string;
  costs: Record<SavingsCostKey, string>;
  sentHome: string;
  sentHomeHint: string;
  goal: string;
  /** Both contain `{currency}`. */
  goalHintInr: string;
  goalHintGulf: string;
  months: string;
  monthsHint: string;
  optional: string;
  /** "In {currency}, each month" */
  perMonth: string;
  invalidAmount: string;
  invalidGoal: string;
  invalidMonths: string;
  errorsFound: string;
  empty: string;
  disclaimer: string;
  resultTitle: string;
  costsTotal: string;
  saving: string;
  sentHomeResult: string;
  /** "About {amount} at our office rate" */
  about: string;
  /** Contain `{months}`. */
  savedOver: string;
  sentOver: string;
  /** "{amount}" over the salary. */
  overspent: string;
  /** `{months}`; the years form also `{years}` and `{rest}`. */
  goalMonths: string;
  goalYearsMonths: string;
  goalNever: string;
  rounded: string;
  notAdded: string;
};

/** Label props of the photo checker client component. */
export type PhotoCheckerLabels = {
  modeLegend: string;
  modes: Record<PhotoCheckMode, string>;
  /** Contain `{min}` (pixels) and `{max}` (file size). */
  modeHints: Record<PhotoCheckMode, string>;
  choose: string;
  chooseHint: Record<PhotoCheckMode, string>;
  nothingUploaded: string;
  reading: string;
  empty: string;
  resultTitle: string;
  overall: Record<PhotoCheckStatus, string>;
  previewAlt: string;
  fileFacts: string;
  fileType: string;
  fileSize: string;
  dimensions: string;
  /** "{width} x {height} pixels" */
  pixels: string;
  checkNames: Record<PhotoCheckKey, string>;
  status: Record<PhotoCheckStatus, string>;
  /** Some contain `{min}` or `{max}`. */
  reasons: Record<PhotoReason, string>;
  clear: string;
};
