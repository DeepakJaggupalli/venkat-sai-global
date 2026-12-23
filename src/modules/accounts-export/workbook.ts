import "server-only";

import { TAX_TREATMENT_LABELS } from "@/components/billing/labels";
import { humanize } from "@/lib/format";
import { formatExportDate } from "@/lib/xlsx-export";
import { prepareSheet, writeBackupWorkbook, type PreparedSheet } from "@/modules/backup/workbook";
import { formatMinorPlain, minorUnitsFor } from "@/modules/commercial/money";

import { ACCOUNTS_SHEET_LABELS, EXPENSE_SOURCE_LABELS, PAYMENT_SOURCE_LABELS, TAX_COLUMNS, taxColumnLabel, type AccountsPeriod, type AccountsSheet, type TotalsLine } from "./rules";
import type { CappedRows, ExpenseRow, InvoiceRow, PaymentRow } from "./types";

/**
 * The accountant's Excel file: one sheet per part chosen (invoices and credit notes, payments received, expenses) and a
 * "Totals per currency" sheet, through the shared backup workbook writer, so every sheet has the same company,
 * description and header rows as every staff download. Amounts are numbers in the currency's own decimals next to a
 * Currency column; tax is copied as recorded (blank when none was recorded). Nothing is converted or added across
 * currencies, and no file is stored.
 */

/** Exact decimal of the currency (never rounded to two places). */
export const accountsAmount = (amountMinor: number, currency: string) => formatMinorPlain(amountMinor, minorUnitsFor(currency));
const num = (amountMinor: number, currency: string) => Number(accountsAmount(amountMinor, currency));
const optionalNum = (amountMinor: number | null | undefined, currency: string) => (amountMinor === null || amountMinor === undefined ? "" : num(amountMinor, currency));

function invoicesSheet(rows: CappedRows<InvoiceRow>, period: AccountsPeriod, maxRows: number): PreparedSheet {
  return prepareSheet(
    {
      sheetName: "Invoices",
      title: `Invoices and credit notes issued, ${period.label} (tax as recorded on each document; void documents listed, not counted)`,
      rows: rows.items,
      total: rows.total,
      columns: [
        { header: "Date", value: (r) => formatExportDate(r.date) },
        { header: "Document", value: (r) => (r.documentType === "credit_note" ? "Credit note" : "Invoice") },
        { header: "Number", value: (r) => r.code },
        { header: "Against invoice", value: (r) => r.originalCode ?? "" },
        { header: "Status", value: (r) => humanize(r.status) },
        { header: "Buyer", value: (r) => r.buyerName },
        { header: "Buyer tax ID type", value: (r) => r.buyerTaxIdType ?? "" },
        { header: "Buyer tax ID", value: (r) => r.buyerTaxIdNumber ?? "" },
        { header: "Place of supply", value: (r) => r.placeOfSupply ?? "" },
        { header: "Tax treatment", value: (r) => TAX_TREATMENT_LABELS[r.taxTreatment] },
        { header: "Buyer PO", value: (r) => r.purchaseOrder ?? "" },
        { header: "Subtotal", value: (r) => num(r.subtotalMinor, r.currency) },
        { header: "Discount", value: (r) => num(r.discountMinor, r.currency) },
        { header: "Taxable value", value: (r) => num(r.subtotalMinor - r.discountMinor, r.currency) },
        ...TAX_COLUMNS.map((kind) => ({ header: taxColumnLabel(kind), value: (r: InvoiceRow) => optionalNum(r.taxByKind[kind], r.currency) })),
        { header: "Tax total", value: (r) => num(r.taxMinor, r.currency) },
        { header: "Total", value: (r) => num(r.totalMinor, r.currency) },
        { header: "Currency", value: (r) => r.currency },
        { header: "Void reason", value: (r) => r.voidReason ?? "", wrap: true },
      ],
    },
    { maxRows },
  );
}

function paymentsSheet(rows: CappedRows<PaymentRow>, period: AccountsPeriod, maxRows: number): PreparedSheet {
  return prepareSheet(
    {
      sheetName: "Payments received",
      title: `Payments received, ${period.label} (invoice payments by date received, UPI payments by date confirmed)`,
      rows: rows.items,
      total: rows.total,
      columns: [
        { header: "Date", value: (r) => formatExportDate(r.date) },
        { header: "Source", value: (r) => PAYMENT_SOURCE_LABELS[r.source] },
        { header: "Number", value: (r) => r.number },
        { header: "Received from", value: (r) => r.party },
        { header: "Invoice", value: (r) => r.invoiceCode ?? "" },
        { header: "Purpose", value: (r) => r.purpose ?? "" },
        { header: "How paid", value: (r) => r.howPaid ?? "" },
        { header: "Reference", value: (r) => r.reference ?? "" },
        { header: "Amount", value: (r) => num(r.amountMinor, r.currency) },
        { header: "Refunded so far", value: (r) => (r.refundedMinor ? num(r.refundedMinor, r.currency) : "") },
        { header: "Gateway fee", value: (r) => optionalNum(r.feeMinor, r.currency) },
        { header: "Currency", value: (r) => r.currency },
        { header: "Status", value: (r) => r.status },
      ],
    },
    { maxRows },
  );
}

function expensesSheet(rows: CappedRows<ExpenseRow>, period: AccountsPeriod, maxRows: number): PreparedSheet {
  return prepareSheet(
    {
      sheetName: "Expenses",
      title: `Expenses paid, ${period.label} (cash put into petty cash is a transfer, listed but not an expense)`,
      rows: rows.items,
      total: rows.total,
      columns: [
        { header: "Date", value: (r) => formatExportDate(r.date) },
        { header: "Book", value: (r) => EXPENSE_SOURCE_LABELS[r.source] },
        { header: "Number", value: (r) => r.number },
        { header: "Type", value: (r) => (r.transfer ? "Transfer" : "Expense") },
        { header: "What for", value: (r) => r.whatFor },
        { header: "Paid to", value: (r) => r.paidTo },
        { header: "How paid", value: (r) => r.howPaid ?? "" },
        { header: "Requirement", value: (r) => r.requirementCode ?? "" },
        { header: "Amount", value: (r) => num(r.amountMinor, r.currency) },
        { header: "Currency", value: (r) => r.currency },
        { header: "Receipt attached", value: (r) => (r.hasReceipt ? "Yes" : "No") },
        { header: "Note", value: (r) => r.note ?? "", wrap: true },
      ],
    },
    { maxRows },
  );
}

function totalsSheet(lines: readonly TotalsLine[], period: AccountsPeriod): PreparedSheet {
  return prepareSheet({
    sheetName: "Totals per currency",
    title: `Totals per currency, ${period.label} (one row per currency: currencies are never added together or converted)`,
    rows: lines,
    total: lines.length,
    columns: [
      { header: "Sheet", value: (r) => ACCOUNTS_SHEET_LABELS[r.sheet] },
      { header: "What", value: (r) => r.what },
      { header: "Currency", value: (r) => r.currency },
      { header: "Entries", value: (r) => r.entries },
      { header: "Taxable value", value: (r) => optionalNum(r.beforeTaxMinor, r.currency) },
      ...TAX_COLUMNS.map((kind) => ({ header: taxColumnLabel(kind), value: (r: TotalsLine) => optionalNum(r.taxByKind?.[kind], r.currency) })),
      { header: "Tax total", value: (r) => optionalNum(r.taxMinor, r.currency) },
      { header: "Amount", value: (r) => num(r.amountMinor, r.currency) },
    ],
  });
}

export async function accountsWorkbook(input: {
  period: AccountsPeriod;
  sheets: readonly AccountsSheet[];
  invoices: CappedRows<InvoiceRow> | null;
  payments: CappedRows<PaymentRow> | null;
  expenses: CappedRows<ExpenseRow> | null;
  totals: readonly TotalsLine[];
  maxRows: number;
}): Promise<Uint8Array> {
  const { period, maxRows } = input;
  const sheets: PreparedSheet[] = [];
  if (input.sheets.includes("invoices") && input.invoices) sheets.push(invoicesSheet(input.invoices, period, maxRows));
  if (input.sheets.includes("payments") && input.payments) sheets.push(paymentsSheet(input.payments, period, maxRows));
  if (input.sheets.includes("expenses") && input.expenses) sheets.push(expensesSheet(input.expenses, period, maxRows));
  sheets.push(totalsSheet(input.totals, period));
  const { bytes } = await writeBackupWorkbook({ sheets });
  return bytes;
}
