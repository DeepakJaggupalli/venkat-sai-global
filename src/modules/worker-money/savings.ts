import { currencyMinorUnits } from "@/lib/format";
import { approxInrMinor } from "@/modules/offer-check/rules";
import type { GulfCurrency } from "@/modules/offer-check/types";

/**
 * Pure rules of the savings planner (client-safe, no data access). Every amount the worker types is in ONE Gulf
 * currency and kept in its minor units; the only rupee figures are single conversions at the rate our office set
 * (rounded to the nearest 100 rupees, shown as "about"). A Gulf amount and a rupee amount are never added together.
 * There is no agent-fee cost line: workers never pay for a job.
 */

/** The monthly cost lines, in screen order. */
export const SAVINGS_COST_KEYS = ["room", "food", "phone", "transport", "other"] as const;
export type SavingsCostKey = (typeof SAVINGS_COST_KEYS)[number];

/** Longest plan the months field accepts (10 years). */
export const MAX_PLAN_MONTHS = 120;
/** Largest goal (major units, rupees or the Gulf currency): 1 crore. */
export const MAX_GOAL_AMOUNT = 10_000_000;

/** "1,50,000" / "250000.50" typed in the goal field -> minor units of `currency`; null when empty, invalid or too big. */
export function parseGoalInput(raw: string, currency: GulfCurrency | "INR"): number | null {
  const value = raw.trim().replace(/,/g, "");
  const decimals = currencyMinorUnits(currency);
  const m = new RegExp(`^(\\d{1,8})(?:\\.(\\d{1,${decimals}}))?$`).exec(value);
  if (!m) return null;
  const minor = Number(m[1]) * 10 ** decimals + Number((m[2] ?? "").padEnd(decimals, "0"));
  return minor > 0 && minor <= MAX_GOAL_AMOUNT * 10 ** decimals ? minor : null;
}

/** "24" -> 24; null when empty, not a whole number or outside 1..MAX_PLAN_MONTHS. */
export function parseMonthsInput(raw: string): number | null {
  const value = raw.trim();
  if (!/^\d{1,3}$/.test(value)) return null;
  const months = Number(value);
  return months >= 1 && months <= MAX_PLAN_MONTHS ? months : null;
}

export type SavingsInput = {
  currency: GulfCurrency;
  salaryMinor: number;
  costsMinor: Record<SavingsCostKey, number>;
  sentHomeMinor: number;
  /** Months the worker plans to work, or null when not given. */
  months: number | null;
  /** The goal in rupees (only with a rate) or in the same Gulf currency; null when not given. */
  goal: { minor: number; currency: GulfCurrency | "INR" } | null;
  /** Rupees for one unit x 10,000 (offer checker rates), or null when our office has not set one for `currency`. */
  rateE4: number | null;
};

export type SavingsPlan = {
  costsMinor: number;
  sentHomeMinor: number;
  /** salary - costs - sent home, per month (may be negative). */
  savingMinor: number;
  /** Costs and money sent home are more than the salary. */
  overspent: boolean;
  /** Saving x months and sent home x months (null without months or without a saving). */
  savedOverMonthsMinor: number | null;
  sentOverMonthsMinor: number | null;
  /** Whole months to reach the goal: null without a goal, "never" when nothing is saved each month or the rupee rate is missing. */
  monthsToGoal: number | "never" | null;
  /** About-rupee figures in paise (rounded to 100 rupees), only with a rate. */
  inr: { savingMinor: number | null; sentHomeMinor: number | null; savedOverMonthsMinor: number | null; sentOverMonthsMinor: number | null } | null;
};

function ceilDiv(a: bigint, b: bigint): bigint {
  return (a + b - BigInt(1)) / b;
}

/**
 * Months until `saving` (Gulf minor units a month) reaches the goal. A rupee goal is compared with the saving at the
 * office rate, in integer maths: months = ceil(goal paise x 10^units x 10^4 / (saving x rateE4 x 100)).
 */
function monthsToReach(input: SavingsInput, savingMinor: number): number | "never" | null {
  const { goal, currency, rateE4 } = input;
  if (!goal) return null;
  if (savingMinor <= 0) return "never";
  if (goal.currency !== "INR") return Number(ceilDiv(BigInt(goal.minor), BigInt(savingMinor)));
  if (rateE4 === null) return "never";
  const scale = BigInt(10 ** currencyMinorUnits(currency) * 10_000);
  return Number(ceilDiv(BigInt(goal.minor) * scale, BigInt(savingMinor) * BigInt(rateE4) * BigInt(100)));
}

/** The plan for one month and over the planned months, all in the salary currency plus the labelled rupee figures. */
export function planSavings(input: SavingsInput): SavingsPlan {
  const costsMinor = SAVINGS_COST_KEYS.reduce((sum, key) => sum + input.costsMinor[key], 0);
  const savingMinor = input.salaryMinor - costsMinor - input.sentHomeMinor;
  const months = input.months;
  const savedOverMonthsMinor = months !== null && savingMinor > 0 ? savingMinor * months : null;
  const sentOverMonthsMinor = months !== null && input.sentHomeMinor > 0 ? input.sentHomeMinor * months : null;
  const toInr = (minor: number | null) => (minor !== null && minor > 0 && input.rateE4 !== null ? approxInrMinor(minor, input.currency, input.rateE4) : null);
  return {
    costsMinor,
    sentHomeMinor: input.sentHomeMinor,
    savingMinor,
    overspent: savingMinor < 0,
    savedOverMonthsMinor,
    sentOverMonthsMinor,
    monthsToGoal: monthsToReach(input, savingMinor),
    inr:
      input.rateE4 === null
        ? null
        : {
            savingMinor: toInr(savingMinor),
            sentHomeMinor: toInr(input.sentHomeMinor),
            savedOverMonthsMinor: toInr(savedOverMonthsMinor),
            sentOverMonthsMinor: toInr(sentOverMonthsMinor),
          },
  };
}

/** Whole months as years and months, for "{years} years {months} months" labels. */
export function splitMonths(total: number): { years: number; months: number } {
  return { years: Math.floor(total / 12), months: total % 12 };
}
