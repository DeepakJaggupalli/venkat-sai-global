/**
 * Pure totals of the office expense book (no I/O; client-safe). Everything is per currency: amounts in different
 * currencies are never added together, compared or converted.
 *
 *   spent             every expense (any way of paying)
 *   petty cash in     cash put into the petty cash box
 *   petty cash out    expenses paid from petty cash
 *   petty cash balance   all petty cash in minus all petty cash out up to the end of the month (carried forward)
 */
import { OFFICE_EXPENSE_CATEGORIES, type OfficeExpenseCategory } from "@/db/schema/office-expenses";

import type { CategoryAmount } from "./types";

/** One month in one currency, as the database sums it. */
export type MonthCurrencySums = { month: string; currency: string; spentMinor: number; pettyInMinor: number; pettyOutMinor: number };

export type MonthCurrencyTotals = MonthCurrencySums & { pettyBalanceMinor: number };

export type MonthTotalsRow = { month: string; cells: Record<string, MonthCurrencyTotals> };

export type MonthTotalsTable = { currencies: string[]; rows: MonthTotalsRow[] };

/** Petty cash balance of `currency` at the end of `month`: everything in minus everything out up to then. */
export function pettyCashBalance(sums: readonly MonthCurrencySums[], currency: string, month: string): number {
  let balance = 0;
  for (const s of sums) if (s.currency === currency && s.month <= month) balance += s.pettyInMinor - s.pettyOutMinor;
  return balance;
}

const isEmpty = (t: MonthCurrencyTotals) => !t.spentMinor && !t.pettyInMinor && !t.pettyOutMinor && !t.pettyBalanceMinor;

/**
 * Rows for `months` (in the order given, usually newest first) with one cell per currency. A currency appears when it
 * has any amount or a petty cash balance in those months; currencies are sorted by code.
 */
export function monthlyTotals(sums: readonly MonthCurrencySums[], months: readonly string[]): MonthTotalsTable {
  const allCurrencies = [...new Set(sums.map((s) => s.currency))].sort();
  const byKey = new Map(sums.map((s) => [`${s.month}|${s.currency}`, s]));
  const rows: MonthTotalsRow[] = months.map((month) => ({
    month,
    cells: Object.fromEntries(
      allCurrencies.map((currency) => {
        const s = byKey.get(`${month}|${currency}`);
        const totals: MonthCurrencyTotals = {
          month,
          currency,
          spentMinor: s?.spentMinor ?? 0,
          pettyInMinor: s?.pettyInMinor ?? 0,
          pettyOutMinor: s?.pettyOutMinor ?? 0,
          pettyBalanceMinor: pettyCashBalance(sums, currency, month),
        };
        return [currency, totals];
      }),
    ),
  }));
  const currencies = allCurrencies.filter((currency) => rows.some((row) => !isEmpty(row.cells[currency]!)));
  return { currencies, rows: rows.map((row) => ({ month: row.month, cells: Object.fromEntries(currencies.map((c) => [c, row.cells[c]!])) })) };
}

export type CategoryTotalsRow = { category: OfficeExpenseCategory; amounts: Record<string, number> };

export type CategoryTotalsTable = { currencies: string[]; rows: CategoryTotalsRow[]; totals: Record<string, number> };

/** Spending of one month by category (in the schema's order), one column per currency, plus the total per currency. */
export function categoryTotals(amounts: readonly CategoryAmount[]): CategoryTotalsTable {
  const currencies = [...new Set(amounts.map((a) => a.currency))].sort();
  const totals: Record<string, number> = Object.fromEntries(currencies.map((c) => [c, 0]));
  const rows: CategoryTotalsRow[] = [];
  for (const category of OFFICE_EXPENSE_CATEGORIES) {
    const mine = amounts.filter((a) => a.category === category && a.amountMinor);
    if (!mine.length) continue;
    const row: CategoryTotalsRow = { category, amounts: {} };
    for (const a of mine) {
      row.amounts[a.currency] = (row.amounts[a.currency] ?? 0) + a.amountMinor;
      totals[a.currency] = (totals[a.currency] ?? 0) + a.amountMinor;
    }
    rows.push(row);
  }
  return { currencies, rows, totals };
}
