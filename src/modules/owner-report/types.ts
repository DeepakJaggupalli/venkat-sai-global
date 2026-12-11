/**
 * Owner weekly report types (client-safe). Every figure is a count or a sum from our own tables for a period; money
 * is kept per currency and never added across currencies.
 */
import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";

export type ReportKind = "week" | "month";

/**
 * A period and the one before it. Instants are [from, to) and [prevFrom, prevTo); calendar-day columns use
 * [startDay, toDay) and [prevStartDay, prevToDay) (YYYY-MM-DD, India time). For the current period (partial) `to` is
 * now and the period before is cut to the same elapsed time.
 */
export type ReportRange = {
  kind: ReportKind;
  startDay: string;
  /** First day after the period (exclusive). */
  endDay: string;
  prevStartDay: string;
  /** Exclusive end for date columns: endDay, or tomorrow for the current period. */
  toDay: string;
  prevToDay: string;
  from: Date;
  to: Date;
  prevFrom: Date;
  prevTo: Date;
  /** "30 Nov to 6 Dec 2026" / "November 2026". */
  label: string;
  /** "the week before" / "October 2026" / "the same days of the week before". */
  prevLabel: string;
  /** Column headings: "This week" / "Week before". */
  columns: { current: string; previous: string };
  partial: boolean;
  /** Start of the period before (null past the 24-month history). */
  prevStart: string | null;
  /** Start of the next period (null at the current period). */
  nextStart: string | null;
  /** The default period (last completed week or month). */
  isDefault: boolean;
};

/** The calendar days of a period that figure links filter by. */
export type ReportPeriodDays = Pick<ReportRange, "startDay" | "toDay">;

/**
 * count: events in the period, compared with the period before. now: the state right now (shown once, no comparison).
 * money / money_now: the same per currency (count and amount).
 */
export type MetricKind = "count" | "now" | "money" | "money_now";

export type MetricDef = {
  key: string;
  label: string;
  kind: MetricKind;
  /** Needed in addition to the section's permission (the list the figure summarises). */
  permission?: PlatformPermission;
  /** The switch of the feature the figure counts: off = the figure is left out and its query never runs. */
  feature?: FeatureKey;
  /** The list the figure comes from, for the report period (money: per currency). */
  href: (period: ReportPeriodDays, currency?: string) => string;
};

export type SectionDef = {
  key: string;
  title: string;
  description: string;
  /** Needed for every figure of the section (dashboard.view is always needed for the report itself). */
  permission?: PlatformPermission;
  feature?: FeatureKey;
  metrics: readonly MetricDef[];
};

export type CountPair = { current: number; previous: number };

export type MoneyTotal = { count: number; amountMinor: number };

export type CurrencyTotal = MoneyTotal & { currency: string };

export type MoneyRow = { currency: string; current: MoneyTotal; previous: MoneyTotal | null; href: string | null };

export type ReportMetric =
  | { key: string; label: string; kind: "count"; current: number; previous: number; href: string | null }
  | { key: string; label: string; kind: "now"; current: number; href: string | null }
  | { key: string; label: string; kind: "money" | "money_now"; rows: MoneyRow[] };

export type ReportSection = { key: string; title: string; description: string; metrics: ReportMetric[] };

export type OwnerReport = { range: ReportRange; sections: ReportSection[]; generatedAt: Date };
