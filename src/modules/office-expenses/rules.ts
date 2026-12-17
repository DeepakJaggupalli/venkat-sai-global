/**
 * Pure rules of the office expense book (no I/O; client-safe): switches, permission, and the month arithmetic the page,
 * the totals and the Excel file share. Months are 'YYYY-MM' strings and days 'YYYY-MM-DD' strings (calendar values in
 * the platform time zone), so no time zone can shift an entry into another month.
 */
import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";

/** The book itself: page, nav item, Revenue & billing tab, actions. */
export const OFFICE_EXPENSES_FEATURE = "commercial.office_expenses" satisfies FeatureKey;
/** Receipt upload. Off: no new uploads; receipts already on entries stay and still open. */
export const OFFICE_EXPENSES_RECEIPTS_FEATURE = "commercial.office_expenses_receipts" satisfies FeatureKey;
/** Excel download (button and route). */
export const OFFICE_EXPENSES_EXPORT_FEATURE = "commercial.office_expenses_export" satisfies FeatureKey;

/** Owner only: no standard role holds it; the owner can grant it in Roles. Read and write alike. */
export const OFFICE_EXPENSES_PERMISSION = "commercial.office_expenses" satisfies PlatformPermission;

export const OFFICE_EXPENSES_PATH = "/admin/commercial/expenses";

/** Entries shown for one month (a small office never comes near it; the page says so when it does). */
export const MONTH_ENTRY_LIMIT = 1000;
/** Months in the month picker at most. */
export const MONTH_PICKER_LIMIT = 120;

// Years 1900 to 2099 only: Postgres refuses year 0 and the book starts in 2000 (checkSpentOn), so a crafted ?month=
// can never reach the database as an invalid date.
const MONTH = /^((?:19|20)\d{2})-(0[1-9]|1[0-2])$/;
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function isMonth(value: string): boolean {
  return MONTH.test(value);
}

/** '2026-12-17' → '2026-12'. */
export function monthOf(day: string): string {
  return day.slice(0, 7);
}

/** The month `by` months after (negative: before) `month`. */
export function shiftMonth(month: string, by: number): string {
  const [year, mon] = month.split("-").map(Number) as [number, number];
  const index = year * 12 + (mon - 1) + by;
  return `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** First and last calendar day of a month. */
export function monthRange(month: string): { from: string; to: string } {
  const [year, mon] = month.split("-").map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, "0")}` };
}

/** '2026-12' → 'December 2026'. */
export function monthLabel(month: string): string {
  const [year, mon] = month.split("-").map(Number) as [number, number];
  return `${MONTH_NAMES[mon - 1] ?? month} ${year}`;
}

/** `count` months ending with `last`, newest first. */
export function monthsBack(last: string, count: number): string[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => shiftMonth(last, -i));
}

/** Months from `first` to `last` (inclusive), newest first, at most `limit`. */
export function monthsBetween(first: string, last: string, limit: number): string[] {
  const out: string[] = [];
  for (let month = last; month >= first && out.length < limit; month = shiftMonth(month, -1)) out.push(month);
  return out;
}
