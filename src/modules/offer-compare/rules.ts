import { currencyMinorUnits } from "@/lib/format";
import { parseAmountInput, takeHome } from "@/modules/offer-check/rules";
import type { GulfCurrency } from "@/modules/offer-check/types";

/**
 * Pure rules of "Compare two job offers" (client-safe, no data access). Each offer is worked out in the minor units of
 * its own Gulf currency with the offer checker's money rules (`parseAmountInput`, `takeHome`); two offers are only
 * ranked on a money row when both use the same currency, and amounts in different currencies are never added,
 * subtracted or converted to rank them. Nothing here says an offer is genuine or safe: that is the offer checker's job.
 */

export const OFFER_SIDES = ["a", "b"] as const;
export type OfferSide = (typeof OFFER_SIDES)[number];

/** Fixed monthly allowances on top of the basic pay, in screen order. */
export const ALLOWANCE_KEYS = ["food", "housing", "transport", "other"] as const;
export type AllowanceKey = (typeof ALLOWANCE_KEYS)[number];

/** Yes / no / not written questions about what the offer letter says, in screen order. */
export const FACT_KEYS = ["overtime", "food_given", "housing_given", "transport_given", "air_ticket", "medical"] as const;
export type FactKey = (typeof FACT_KEYS)[number];

export const TRI_ANSWERS = ["yes", "no", "not_written"] as const;
export type TriAnswer = (typeof TRI_ANSWERS)[number];

/** Free-text name of an offer ("Dubai welder"): kept in React memory only, never shared. */
export const OFFER_LABEL_MAX = 60;

/** Number fields: whole numbers, except hours a day (one decimal allowed, e.g. 8.5). */
export const NUMBER_BOUNDS = {
  hours: { min: 1, max: 16 },
  days: { min: 1, max: 7 },
  months: { min: 1, max: 60 },
  leave: { min: 0, max: 60 },
} as const;
export type NumberField = keyof typeof NUMBER_BOUNDS;

/** Every field that can hold an invalid value. */
export type OfferField = "basic" | "costs" | AllowanceKey | NumberField;

/** What the worker typed for one offer (strings, as typed). */
export type OfferForm = {
  label: string;
  country: string;
  currency: GulfCurrency;
  basic: string;
  allowances: Record<AllowanceKey, string>;
  costs: string;
  hours: string;
  days: string;
  months: string;
  leave: string;
  facts: Partial<Record<FactKey, TriAnswer>>;
};

export function emptyOffer(currency: GulfCurrency): OfferForm {
  return {
    label: "",
    country: "",
    currency,
    basic: "",
    allowances: { food: "", housing: "", transport: "", other: "" },
    costs: "",
    hours: "",
    days: "",
    months: "",
    leave: "",
    facts: {},
  };
}

/** The worked-out figures of one offer; null where a needed field is empty. Money in the offer's own currency. */
export type OfferFigures = {
  currency: GulfCurrency;
  /** Basic + allowances - own costs (negative when costs are higher); null until the basic pay is typed. */
  takeHomeMinor: number | null;
  negative: boolean;
  /** Take-home per hour worked ("about"), only with hours a day and days a week. */
  perHourMinor: number | null;
  /** Hours a week (hours a day x days a week), in tenths of an hour. */
  weekTenths: number | null;
  months: number | null;
  /** Take-home x contract months. */
  contractTotalMinor: number | null;
  leaveDays: number | null;
};

/** "8" / "8.5" -> tenths of an hour (85); null when not a number with at most one decimal. */
function parseTenths(raw: string): number | null {
  const m = /^(\d{1,2})(?:\.(\d))?$/.exec(raw.trim());
  return m ? Number(m[1]) * 10 + Number(m[2] ?? "0") : null;
}

function parseWhole(raw: string): number | null {
  return /^\d{1,3}$/.test(raw.trim()) ? Number(raw.trim()) : null;
}

/** A number field as a value inside its bounds (hours in tenths); null when empty, `undefined` when invalid. */
function readNumber(field: NumberField, raw: string): number | null | undefined {
  if (!raw.trim()) return null;
  const { min, max } = NUMBER_BOUNDS[field];
  if (field === "hours") {
    const tenths = parseTenths(raw);
    return tenths !== null && tenths >= min * 10 && tenths <= max * 10 ? tenths : undefined;
  }
  const value = parseWhole(raw);
  return value !== null && value >= min && value <= max ? value : undefined;
}

/** An amount field in minor units; 0 when empty, `undefined` when invalid or over the monthly limit. */
function readAmount(raw: string, currency: GulfCurrency): number | undefined {
  if (!raw.trim()) return 0;
  return parseAmountInput(raw, currency) ?? undefined;
}

/** Average weeks in a month (52 weeks / 12 months), used only for the "about" hourly figure. */
const WEEKS_PER_YEAR = 52;

/** Read one offer: the fields that are invalid (screen order) and the figures (null while any field is invalid). */
export function readOffer(form: OfferForm): { errors: OfferField[]; figures: OfferFigures | null } {
  const errors: OfferField[] = [];
  const basic = readAmount(form.basic, form.currency);
  if (basic === undefined) errors.push("basic");
  let allowancesMinor = 0;
  for (const key of ALLOWANCE_KEYS) {
    const value = readAmount(form.allowances[key], form.currency);
    if (value === undefined) errors.push(key);
    else allowancesMinor += value;
  }
  const costs = readAmount(form.costs, form.currency);
  if (costs === undefined) errors.push("costs");
  const numbers = {} as Record<NumberField, number | null>;
  for (const field of Object.keys(NUMBER_BOUNDS) as NumberField[]) {
    const value = readNumber(field, form[field]);
    if (value === undefined) errors.push(field);
    numbers[field] = value ?? null;
  }
  if (errors.length || basic === undefined || costs === undefined) return { errors, figures: null };

  const pay = form.basic.trim() ? takeHome({ basicMinor: basic, allowancesMinor, costsMinor: costs }) : null;
  const takeHomeMinor = pay?.totalMinor ?? null;
  const positive = takeHomeMinor !== null && !pay?.negative;
  const weekTenths = numbers.hours !== null && numbers.days !== null ? numbers.hours * numbers.days : null;
  // Take-home a month / hours a month, where hours a month = hours a week x 52 / 12 (weekTenths is in tenths).
  const perHourMinor = positive && weekTenths ? Math.round((takeHomeMinor * 12 * 10) / (weekTenths * WEEKS_PER_YEAR)) : null;
  return {
    errors,
    figures: {
      currency: form.currency,
      takeHomeMinor,
      negative: Boolean(pay?.negative),
      perHourMinor,
      weekTenths,
      months: numbers.months,
      contractTotalMinor: positive && numbers.months !== null ? takeHomeMinor * numbers.months : null,
      leaveDays: numbers.leave,
    },
  };
}

/** Which offer has more on a row: a side, "same", or null when either is missing or the units differ. */
export type RowMark = OfferSide | "same" | null;

export function higherOf(a: number | null, b: number | null, sameUnit: boolean): RowMark {
  if (!sameUnit || a === null || b === null) return null;
  if (a === b) return "same";
  return a > b ? "a" : "b";
}

/** Both offers' money rows may be ranked only when both offers use the same currency. */
export function sameCurrency(a: OfferFigures | null, b: OfferFigures | null): boolean {
  return Boolean(a && b && a.currency === b.currency);
}

/** "AED 1,500" / "KWD 250.5": the currency code first, for the WhatsApp text (never a symbol that could be misread). */
export function amountWithCode(minor: number, currency: GulfCurrency, intlLocale = "en-IN"): string {
  const units = currencyMinorUnits(currency);
  const number = new Intl.NumberFormat(intlLocale, { minimumFractionDigits: 0, maximumFractionDigits: units }).format(minor / 10 ** units);
  return `${currency} ${number}`;
}

/** Tenths of an hour as "45" / "47.5" in the reader's number format. */
export function formatTenths(tenths: number, intlLocale = "en-IN"): string {
  return new Intl.NumberFormat(intlLocale, { maximumFractionDigits: 1 }).format(tenths / 10);
}

/** Longest WhatsApp text: keeps the wa.me link short. */
export const SHARE_TEXT_MAX = 1200;

/**
 * The short share text, built in the browser in the page language from labelled lines. It holds no personal data: no
 * offer names typed by the worker, only "Offer A" / "Offer B", the country chosen and amounts with currency codes.
 */
export function compareShareText(intro: string, lines: readonly string[]): string {
  const text = [intro, ...lines].join("\n");
  return text.length > SHARE_TEXT_MAX ? `${text.slice(0, SHARE_TEXT_MAX - 1).trimEnd()}…` : text;
}
