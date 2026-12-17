import "server-only";

import { formatExportDate, formatExportDateTime } from "@/lib/xlsx-export";
import { prepareSheet, writeBackupWorkbook } from "@/modules/backup/workbook";
import { formatMinorPlain, minorUnitsFor } from "@/modules/commercial/money";

import { OFFICE_EXPENSE_CATEGORY_LABELS, OFFICE_EXPENSE_KIND_LABELS, OFFICE_EXPENSE_METHOD_LABELS } from "./labels";
import { monthLabel } from "./rules";
import type { MonthTotalsTable } from "./totals";
import type { OfficeExpenseItem } from "./types";

/**
 * The Excel file of the office expense book: sheet 1 lists the entries of a date range, sheet 2 the monthly totals
 * per currency (one row per month and currency, never added across currencies). Same layout as every staff download
 * (company row, description row, header row). Amounts are numbers in the currency's own decimals next to a Currency
 * column; receipts are never linked from the file (it only says whether one is attached).
 */

const amount = (amountMinor: number, currency: string) => Number(formatMinorPlain(amountMinor, minorUnitsFor(currency)));

type MonthLine = { month: string; currency: string; spent: number; pettyIn: number; pettyOut: number; balance: number };

export async function officeExpensesWorkbook(input: {
  entries: readonly OfficeExpenseItem[];
  /** Entries in the range (more than `entries` when the export limit cut them). */
  totalEntries: number;
  from: string;
  to: string;
  monthly: MonthTotalsTable;
  maxRows: number;
}): Promise<Uint8Array> {
  const period = `${formatExportDate(input.from)} to ${formatExportDate(input.to)}`;
  const lines: MonthLine[] = input.monthly.rows.flatMap((row) =>
    input.monthly.currencies.map((currency) => {
      const t = row.cells[currency]!;
      return {
        month: row.month,
        currency,
        spent: amount(t.spentMinor, currency),
        pettyIn: amount(t.pettyInMinor, currency),
        pettyOut: amount(t.pettyOutMinor, currency),
        balance: amount(t.pettyBalanceMinor, currency),
      };
    }),
  );

  const entriesSheet = prepareSheet(
    {
      sheetName: "Entries",
      title: `Office expenses, ${period}`,
      rows: input.entries,
      total: input.totalEntries,
      columns: [
        { header: "Date", value: (r) => formatExportDate(r.spentOn) },
        { header: "Type", value: (r) => OFFICE_EXPENSE_KIND_LABELS[r.kind] },
        { header: "What for", value: (r) => (r.category ? OFFICE_EXPENSE_CATEGORY_LABELS[r.category] : "") },
        { header: "Paid to", value: (r) => r.paidTo ?? "" },
        { header: "How paid", value: (r) => (r.method ? OFFICE_EXPENSE_METHOD_LABELS[r.method] : "") },
        { header: "Amount", value: (r) => amount(r.amountMinor, r.currency) },
        { header: "Currency", value: (r) => r.currency },
        { header: "Note", value: (r) => r.note ?? "", wrap: true },
        { header: "Receipt attached", value: (r) => (r.receipt ? "Yes" : "No") },
        { header: "Added by", value: (r) => r.createdByName ?? "" },
        { header: "Added on", value: (r) => formatExportDateTime(r.createdAt) },
      ],
    },
    { maxRows: input.maxRows },
  );

  const totalsSheet = prepareSheet({
    sheetName: "Monthly totals",
    title: `Monthly totals per currency, ${period} (currencies are never added together)`,
    rows: lines,
    total: lines.length,
    columns: [
      { header: "Month", value: (r) => monthLabel(r.month) },
      { header: "Currency", value: (r) => r.currency },
      { header: "Spent", value: (r) => r.spent },
      { header: "Petty cash in", value: (r) => r.pettyIn },
      { header: "Petty cash out", value: (r) => r.pettyOut },
      { header: "Petty cash balance at month end", value: (r) => r.balance },
    ],
  });

  const { bytes } = await writeBackupWorkbook({ sheets: [entriesSheet, totalsSheet] });
  return bytes;
}
