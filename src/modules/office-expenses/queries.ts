import "server-only";

import { and, asc, count, desc, eq, gte, isNull, lte, min, sql } from "drizzle-orm";

import { db } from "@/db";
import { countries, officeExpenses, users, type OfficeExpenseRow } from "@/db/schema";
import { getFiles, toFileSummary, type FileSummary } from "@/modules/files";
import type { StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { currencyOptions } from "@/modules/taxonomy/queries";

import { assertOfficeExpensesStaff } from "./access";
import { MONTH_ENTRY_LIMIT, monthOf, monthRange } from "./rules";
import type { MonthCurrencySums } from "./totals";
import type { CategoryAmount, OfficeExpenseItem } from "./types";

/**
 * Reads of the office expense book (commercial.office_expenses). Removed entries (deletedAt) never count. Every sum is
 * grouped by currency; currencies are never added together or converted.
 */

/** Entries in one Excel file. */
export const OFFICE_EXPENSES_EXPORT_LIMIT = 5000;

const live = isNull(officeExpenses.deletedAt);

// Literal format (not a bound parameter) so the same expression can be grouped by.
const monthExpr = sql<string>`to_char(${officeExpenses.spentOn}, ${sql.raw("'YYYY-MM'")})`;

async function toItems(rows: { entry: OfficeExpenseRow; createdByName: string | null }[]): Promise<OfficeExpenseItem[]> {
  const ids = rows.map((r) => r.entry.receiptFileId).filter((id): id is string => Boolean(id));
  const receipts = new Map<string, FileSummary>((await getFiles(ids)).map((file) => [file.id, toFileSummary(file)]));
  return rows.map(({ entry, createdByName }) => ({
    id: entry.id,
    kind: entry.kind,
    category: entry.category,
    method: entry.method,
    amountMinor: entry.amountMinor,
    currency: entry.currency,
    spentOn: entry.spentOn,
    paidTo: entry.paidTo,
    note: entry.note,
    receipt: entry.receiptFileId ? (receipts.get(entry.receiptFileId) ?? null) : null,
    createdByName,
    createdAt: entry.createdAt,
  }));
}

async function listEntries(from: string, to: string, limit: number): Promise<{ items: OfficeExpenseItem[]; total: number }> {
  const where = and(live, gte(officeExpenses.spentOn, from), lte(officeExpenses.spentOn, to));
  const [rows, [counted]] = await Promise.all([
    db
      .select({ entry: officeExpenses, createdByName: users.displayName })
      .from(officeExpenses)
      .leftJoin(users, eq(users.id, officeExpenses.createdByUserId))
      .where(where)
      .orderBy(desc(officeExpenses.spentOn), desc(officeExpenses.createdAt), asc(officeExpenses.id))
      .limit(limit),
    db.select({ total: count() }).from(officeExpenses).where(where),
  ]);
  return { items: await toItems(rows), total: counted?.total ?? rows.length };
}

/** Entries of one month ('YYYY-MM'), newest date first, at most MONTH_ENTRY_LIMIT. */
export async function listMonthExpenses(ctx: StaffContext, month: string): Promise<{ items: OfficeExpenseItem[]; total: number }> {
  assertOfficeExpensesStaff(ctx);
  const { from, to } = monthRange(month);
  return listEntries(from, to, MONTH_ENTRY_LIMIT);
}

/** Entries between two days (inclusive) for the Excel file, at most OFFICE_EXPENSES_EXPORT_LIMIT. */
export async function listExpensesForExport(ctx: StaffContext, from: string, to: string): Promise<{ items: OfficeExpenseItem[]; total: number }> {
  assertOfficeExpensesStaff(ctx);
  return listEntries(from, to, OFFICE_EXPENSES_EXPORT_LIMIT);
}

/**
 * Sums per month and currency up to `until` (inclusive month), all time back: the petty cash balance is carried
 * forward from the first entry, so earlier months must count too.
 */
export async function getMonthlySums(ctx: StaffContext, until: string): Promise<MonthCurrencySums[]> {
  assertOfficeExpensesStaff(ctx);
  const rows = await db
    .select({
      month: monthExpr,
      currency: officeExpenses.currency,
      spent: sql<string>`coalesce(sum(${officeExpenses.amountMinor}) filter (where ${officeExpenses.kind} = 'expense'), 0)`,
      pettyIn: sql<string>`coalesce(sum(${officeExpenses.amountMinor}) filter (where ${officeExpenses.kind} = 'petty_cash_in'), 0)`,
      pettyOut: sql<string>`coalesce(sum(${officeExpenses.amountMinor}) filter (where ${officeExpenses.kind} = 'expense' and ${officeExpenses.method} = 'petty_cash'), 0)`,
    })
    .from(officeExpenses)
    .where(and(live, lte(officeExpenses.spentOn, monthRange(until).to)))
    .groupBy(monthExpr, officeExpenses.currency);
  return rows.map((r) => ({ month: r.month, currency: r.currency, spentMinor: Number(r.spent), pettyInMinor: Number(r.pettyIn), pettyOutMinor: Number(r.pettyOut) }));
}

/** What one month's expenses were for, per currency. */
export async function getCategoryAmounts(ctx: StaffContext, month: string): Promise<CategoryAmount[]> {
  assertOfficeExpensesStaff(ctx);
  const { from, to } = monthRange(month);
  const rows = await db
    .select({ category: officeExpenses.category, currency: officeExpenses.currency, amount: sql<string>`sum(${officeExpenses.amountMinor})` })
    .from(officeExpenses)
    .where(and(live, eq(officeExpenses.kind, "expense"), gte(officeExpenses.spentOn, from), lte(officeExpenses.spentOn, to)))
    .groupBy(officeExpenses.category, officeExpenses.currency);
  return rows.flatMap((r) => (r.category ? [{ category: r.category, currency: r.currency, amountMinor: Number(r.amount) }] : []));
}

/** Month of the oldest entry ('YYYY-MM'), or null while the book is empty. */
export async function earliestExpenseMonth(ctx: StaffContext): Promise<string | null> {
  assertOfficeExpensesStaff(ctx);
  const [row] = await db.select({ first: min(officeExpenses.spentOn) }).from(officeExpenses).where(live);
  return row?.first ? monthOf(row.first) : null;
}

/**
 * Currency the forms start with: the home country's currency (Settings, platform.home_country) when it is an active
 * currency, else the first active currency. Never assumed.
 */
export async function defaultExpenseCurrency(): Promise<string | null> {
  const [options, home] = await Promise.all([currencyOptions(), getSetting("platform.home_country")]);
  const [country] = await db.select({ currency: countries.currencyCode }).from(countries).where(eq(countries.code, home)).limit(1);
  const homeCurrency = country?.currency ?? null;
  if (homeCurrency && options.some((o) => o.value === homeCurrency)) return homeCurrency;
  return options[0]?.value ?? null;
}
