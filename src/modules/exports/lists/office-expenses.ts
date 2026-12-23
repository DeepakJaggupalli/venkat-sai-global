import "server-only";

import { z } from "zod";

import { formatExportDate, formatExportDateTime, type XlsxColumn } from "@/lib/xlsx-export";
import { formatMinorPlain, minorUnitsFor } from "@/modules/commercial/money";
import type { StaffContext } from "@/modules/identity/authz";
import { OFFICE_EXPENSE_CATEGORY_LABELS, OFFICE_EXPENSE_KIND_LABELS, OFFICE_EXPENSE_METHOD_LABELS, PER_CURRENCY_RULE } from "@/modules/office-expenses/labels";
import { listExpensesForExport } from "@/modules/office-expenses/queries";
import { monthOf, monthRange } from "@/modules/office-expenses/rules";
import type { OfficeExpenseItem } from "@/modules/office-expenses/types";
import { platformZone } from "@/modules/requirement-costs/access";
import { todayInZone } from "@/modules/training/rules";

import type { ExportSheet } from "../http";

import { optionalDay } from "./filters";
import { OFFICE_EXPENSE_EXPORT_HEADERS } from "./headers";

/**
 * The office expense book as an export centre list (exports.list_office_expenses under commercial.office_expenses and
 * commercial.office_expenses_export; OFFICE_EXPENSES_PERMISSION only, the owner's, as the book's own download). The
 * entries of a range of days, this month by default (as the book's download). Each amount is a number in its
 * currency's decimals next to a Currency column; nothing is ever added up across currencies. Receipts are not linked
 * (the file only says whether one is attached).
 */

export const officeExpenseExportFiltersSchema = z
  .object({ from: optionalDay, to: optionalDay })
  .transform((v) => (v.from && v.to && v.from > v.to ? { from: v.to, to: v.from } : v));
export type OfficeExpenseExportFilters = z.output<typeof officeExpenseExportFiltersSchema>;

const amount = (amountMinor: number, currency: string) => Number(formatMinorPlain(amountMinor, minorUnitsFor(currency)));

export async function officeExpenseExportSheet(ctx: StaffContext, filters: OfficeExpenseExportFilters): Promise<ExportSheet<OfficeExpenseItem>> {
  const thisMonth = monthRange(monthOf(todayInZone(platformZone())));
  const from = filters.from ?? (filters.to ? monthRange(monthOf(filters.to)).from : thisMonth.from);
  const to = filters.to ?? (filters.from ? monthRange(monthOf(filters.from)).to : thisMonth.to);
  const entries = await listExpensesForExport(ctx, from, to);
  const byHeader: Record<(typeof OFFICE_EXPENSE_EXPORT_HEADERS)[number], XlsxColumn<OfficeExpenseItem>["value"]> = {
    Date: (r) => formatExportDate(r.spentOn),
    Type: (r) => OFFICE_EXPENSE_KIND_LABELS[r.kind],
    "What for": (r) => (r.category ? OFFICE_EXPENSE_CATEGORY_LABELS[r.category] : ""),
    "Paid to": (r) => r.paidTo ?? "",
    "How paid": (r) => (r.method ? OFFICE_EXPENSE_METHOD_LABELS[r.method] : ""),
    Amount: (r) => amount(r.amountMinor, r.currency),
    Currency: (r) => r.currency,
    Note: (r) => r.note ?? "",
    "Receipt attached": (r) => (r.receipt ? "Yes" : "No"),
    "Added by": (r) => r.createdByName ?? "",
    "Added on": (r) => formatExportDateTime(r.createdAt),
  };
  return {
    title: "Office expense book",
    filters: [`${formatExportDate(from)} to ${formatExportDate(to)}`, PER_CURRENCY_RULE],
    filterValues: { from, to },
    rows: entries.items,
    total: entries.total,
    columns: OFFICE_EXPENSE_EXPORT_HEADERS.map((header) => ({ header, value: byHeader[header], wrap: header === "Note" || undefined })),
  };
}
