/**
 * Pure rules of the accounts export (no I/O; client-safe): switches, permissions, which parts of the file the viewer
 * may download, the totals per currency and the Tally voucher rows. Money stays in integer minor units next to its
 * currency; amounts in different currencies are never added, compared or converted. Tax is copied as recorded on each
 * invoice: no rate is worked out or assumed here.
 */
import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";
import type { TaxRateKind } from "@/db/schema/commercial";
import { TAX_KIND_LABELS } from "@/modules/commercial/tax";
import { monthLabel, monthOf, monthRange, monthsBetween } from "@/modules/office-expenses/rules";

import type { AccountsSummary, ExpenseRow, InvoiceRow, PaymentRow } from "./types";

/** The page, its nav item and the download route. */
export const ACCOUNTS_EXPORT_FEATURE = "commercial.accounts_export" satisfies FeatureKey;
export const ACCOUNTS_INVOICES_FEATURE = "accounts.invoices" satisfies FeatureKey;
export const ACCOUNTS_PAYMENTS_FEATURE = "accounts.payments" satisfies FeatureKey;
export const ACCOUNTS_EXPENSES_FEATURE = "accounts.expenses" satisfies FeatureKey;
export const ACCOUNTS_TALLY_FEATURE = "accounts.tally_csv" satisfies FeatureKey;
/** Sources that keep their own switches. */
export const UPI_PAYMENTS_FEATURE = "payments.upi" satisfies FeatureKey;
export const OFFICE_BOOK_FEATURE = "commercial.office_expenses" satisfies FeatureKey;
export const REQUIREMENT_COSTS_SOURCE_FEATURE = "commercial.requirement_costs" satisfies FeatureKey;

/** Page and file. */
export const ACCOUNTS_EXPORT_PERMISSION = "commercial.reports" satisfies PlatformPermission;
/** Office expense book rows (owner only by default). */
export const OFFICE_BOOK_PERMISSION = "commercial.office_expenses" satisfies PlatformPermission;

export const ACCOUNTS_EXPORT_PATH = "/admin/commercial/accounts-export";
export const ACCOUNTS_DOWNLOAD_PATH = `${ACCOUNTS_EXPORT_PATH}/download`;

/** A period is one month or a date range of at most this many calendar months. */
export const ACCOUNTS_MAX_MONTHS = 12;

export const ACCOUNTS_SHEETS = ["invoices", "payments", "expenses"] as const;
export type AccountsSheet = (typeof ACCOUNTS_SHEETS)[number];

export const ACCOUNTS_SHEET_LABELS: Record<AccountsSheet, string> = {
  invoices: "Invoices and credit notes",
  payments: "Payments received",
  expenses: "Expenses",
};

export const PER_CURRENCY_NOTE = "Each currency has its own total: currencies are never added together or converted.";
export const TAX_AS_RECORDED_NOTE = "Tax is copied exactly as recorded on each invoice. Nothing is worked out again and no rate is assumed; a blank cell means none was recorded.";

// ---------------------------------------------------------------------------
// Period
// ---------------------------------------------------------------------------

export type AccountsPeriod = { from: string; to: string; label: string; month: string | null };

/** Calendar months touched by a range ('YYYY-MM-DD', inclusive). */
export function monthsInRange(from: string, to: string): number {
  return monthsBetween(monthOf(from), monthOf(to), ACCOUNTS_MAX_MONTHS + 1).length;
}

const dayLabel = (day: string) => {
  const [year, month, date] = day.split("-");
  return `${date}-${month}-${year}`;
};

/** One month ('YYYY-MM'), a date range, or this month (the month of `today`). */
export function resolvePeriod(input: { month?: string; from?: string; to?: string }, today: string): AccountsPeriod {
  if (input.from && input.to) {
    const whole = monthRange(monthOf(input.from));
    if (monthOf(input.from) === monthOf(input.to) && input.from === whole.from && input.to === whole.to) return { ...whole, label: monthLabel(monthOf(input.from)), month: monthOf(input.from) };
    return { from: input.from, to: input.to, label: `${dayLabel(input.from)} to ${dayLabel(input.to)}`, month: null };
  }
  const month = input.month ?? monthOf(today);
  return { ...monthRange(month), label: monthLabel(month), month };
}

// ---------------------------------------------------------------------------
// Which parts the viewer may download
// ---------------------------------------------------------------------------

export type AccountsParts = {
  invoices: boolean;
  /** Invoice payments always; UPI payments while payments.upi is on. */
  payments: { upi: boolean } | null;
  /** Office expense book (switch + permission) and requirement costs (switch); null when neither is available. */
  expenses: { office: boolean; costs: boolean } | null;
  tally: boolean;
};

/** `on` already applies parent switches (enabledFeatures). */
export function availableParts(on: ReadonlySet<FeatureKey>, canOfficeBook: boolean): AccountsParts {
  if (!on.has(ACCOUNTS_EXPORT_FEATURE)) return { invoices: false, payments: null, expenses: null, tally: false };
  const office = on.has(OFFICE_BOOK_FEATURE) && canOfficeBook;
  const costs = on.has(REQUIREMENT_COSTS_SOURCE_FEATURE);
  return {
    invoices: on.has(ACCOUNTS_INVOICES_FEATURE),
    payments: on.has(ACCOUNTS_PAYMENTS_FEATURE) ? { upi: on.has(UPI_PAYMENTS_FEATURE) } : null,
    expenses: on.has(ACCOUNTS_EXPENSES_FEATURE) && (office || costs) ? { office, costs } : null,
    tally: on.has(ACCOUNTS_TALLY_FEATURE),
  };
}

export function availableSheets(parts: AccountsParts): AccountsSheet[] {
  return ACCOUNTS_SHEETS.filter((sheet) => (sheet === "invoices" ? parts.invoices : Boolean(parts[sheet])));
}

/** Sheets asked for that the viewer may have (none asked = every available sheet). */
export function chooseSheets(asked: readonly AccountsSheet[] | undefined, parts: AccountsParts): AccountsSheet[] {
  const available = availableSheets(parts);
  return asked?.length ? available.filter((sheet) => asked.includes(sheet)) : available;
}

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

/** Tax kinds that get their own column (the ones an invoice line can carry other than "none"). */
export const TAX_COLUMNS = ["gst_cgst", "gst_sgst", "gst_igst", "vat", "sales_tax"] as const satisfies readonly TaxRateKind[];
export type TaxColumn = (typeof TAX_COLUMNS)[number];

export function taxColumnLabel(kind: TaxColumn): string {
  return TAX_KIND_LABELS[kind];
}

export const PAYMENT_SOURCE_LABELS: Record<PaymentRow["source"], string> = { invoice_payment: "Invoice payment", upi: "UPI payment" };
export const EXPENSE_SOURCE_LABELS: Record<ExpenseRow["source"], string> = { office: "Office expense book", requirement: "Requirement cost" };

// ---------------------------------------------------------------------------
// Totals per currency
// ---------------------------------------------------------------------------

export type TotalsLine = {
  sheet: AccountsSheet;
  /** What the line counts, e.g. "Invoices issued". */
  what: string;
  currency: string;
  entries: number;
  /** Invoices and credit notes only (null elsewhere). */
  beforeTaxMinor: number | null;
  taxMinor: number | null;
  taxByKind: Partial<Record<TaxColumn, number>> | null;
  amountMinor: number;
  /** Not part of the sheet's money total (petty cash top-ups are transfers). */
  transfer: boolean;
};

const byCurrency = <T extends { currency: string }>(rows: readonly T[]) => [...rows].sort((a, b) => a.currency.localeCompare(b.currency));

/**
 * One line per (sheet, what, currency), in sheet order. Void invoices and drafts never count; credit notes are their
 * own line (never subtracted from invoices here, so the accountant sees both as recorded).
 */
export function totalsLines(summary: AccountsSummary, sheets: readonly AccountsSheet[]): TotalsLine[] {
  const lines: TotalsLine[] = [];
  if (sheets.includes("invoices")) {
    for (const doc of ["invoice", "credit_note"] as const) {
      for (const r of byCurrency(summary.invoices.filter((x) => x.documentType === doc))) {
        lines.push({
          sheet: "invoices",
          what: doc === "invoice" ? "Invoices issued" : "Credit notes issued",
          currency: r.currency,
          entries: r.entries,
          beforeTaxMinor: r.beforeTaxMinor,
          taxMinor: r.taxMinor,
          taxByKind: r.taxByKind,
          amountMinor: r.totalMinor,
          transfer: false,
        });
      }
    }
  }
  if (sheets.includes("payments")) {
    for (const source of ["invoice_payment", "upi"] as const) {
      for (const r of byCurrency(summary.payments.filter((x) => x.source === source))) {
        lines.push({ sheet: "payments", what: source === "upi" ? "UPI payments confirmed" : "Invoice payments received", currency: r.currency, entries: r.entries, beforeTaxMinor: null, taxMinor: null, taxByKind: null, amountMinor: r.amountMinor, transfer: false });
      }
    }
  }
  if (sheets.includes("expenses")) {
    const groups = [
      { key: "office", what: "Office expenses", transfer: false },
      { key: "requirement", what: "Requirement costs", transfer: false },
      { key: "petty_cash_in", what: "Cash put into petty cash (transfer, not an expense)", transfer: true },
    ] as const;
    for (const group of groups) {
      for (const r of byCurrency(summary.expenses.filter((x) => x.group === group.key))) {
        lines.push({ sheet: "expenses", what: group.what, currency: r.currency, entries: r.entries, beforeTaxMinor: null, taxMinor: null, taxByKind: null, amountMinor: r.amountMinor, transfer: group.transfer });
      }
    }
  }
  return lines;
}

/** Rows in the period per sheet (before the row cap). */
export function sheetCounts(summary: AccountsSummary): Record<AccountsSheet, number> {
  const count = (rows: readonly { entries: number }[]) => rows.reduce((n, r) => n + r.entries, 0);
  return { invoices: count(summary.invoices) + summary.voidInvoices, payments: count(summary.payments), expenses: count(summary.expenses) };
}

// ---------------------------------------------------------------------------
// Tally voucher rows
// ---------------------------------------------------------------------------

export const TALLY_VOUCHER_TYPES = ["Sales", "Credit Note", "Receipt", "Payment"] as const;
export type TallyVoucherType = (typeof TALLY_VOUCHER_TYPES)[number];

export type TallyLedgers = { sales: string; receipt: string; expense: string };

export type VoucherRow = {
  /** DD-MM-YYYY. */
  date: string;
  voucherType: TallyVoucherType;
  voucherNo: string;
  party: string;
  ledger: string;
  /** Plain decimal in the currency's own decimals ("1250.50"). */
  amount: string;
  currency: string;
  narration: string;
};

/** 'YYYY-MM-DD' → 'DD-MM-YYYY'. */
export function tallyDate(day: string): string {
  return dayLabel(day);
}

/** First 8 characters of the id, upper case: a short stable number for entries that have no code. */
export function shortId(id: string): string {
  return id.replace(/-/g, "").slice(0, 8).toUpperCase();
}

const joinNote = (parts: readonly (string | null | undefined | false)[]) => parts.filter(Boolean).join("; ");

type Amount = (amountMinor: number, currency: string) => string;

/**
 * Voucher rows in date order: Sales (invoices), Credit Note (credit notes), Receipt (payments received) and Payment
 * (expenses). Void invoices and petty cash top-ups (transfers within the office) are left out. Ledgers come from the
 * settings exactly as typed, blank when not set.
 */
export function voucherRows(input: { invoices: readonly InvoiceRow[]; payments: readonly PaymentRow[]; expenses: readonly ExpenseRow[]; ledgers: TallyLedgers; amount: Amount }): VoucherRow[] {
  const { ledgers, amount } = input;
  const keyed: [string, VoucherRow][] = [];
  const add = (key: string, row: VoucherRow) => keyed.push([key, row]);
  for (const inv of input.invoices) {
    if (inv.status === "void") continue;
    const credit = inv.documentType === "credit_note";
    add(`${inv.date}|1|${inv.code}`, {
      date: tallyDate(inv.date),
      voucherType: credit ? "Credit Note" : "Sales",
      voucherNo: inv.code,
      party: inv.buyerName,
      ledger: ledgers.sales,
      amount: amount(inv.totalMinor, inv.currency),
      currency: inv.currency,
      narration: joinNote([
        credit && inv.originalCode ? `Credit note against ${inv.originalCode}` : null,
        inv.buyerTaxId ? `Buyer tax ID ${inv.buyerTaxId}` : null,
        inv.purchaseOrder ? `PO ${inv.purchaseOrder}` : null,
        inv.taxMinor > 0 ? `Tax ${amount(inv.taxMinor, inv.currency)} as recorded` : null,
      ]),
    });
  }
  for (const pay of input.payments) {
    add(`${pay.date}|2|${pay.number}`, {
      date: tallyDate(pay.date),
      voucherType: "Receipt",
      voucherNo: pay.number,
      party: pay.party,
      ledger: ledgers.receipt,
      amount: amount(pay.amountMinor, pay.currency),
      currency: pay.currency,
      narration: joinNote([pay.invoiceCode ? `Against ${pay.invoiceCode}` : null, pay.purpose, pay.howPaid ? `By ${pay.howPaid}` : null, pay.reference ? `Ref ${pay.reference}` : null]),
    });
  }
  for (const exp of input.expenses) {
    if (exp.transfer) continue;
    add(`${exp.date}|3|${exp.number}`, {
      date: tallyDate(exp.date),
      voucherType: "Payment",
      voucherNo: exp.number,
      party: exp.paidTo,
      ledger: ledgers.expense,
      amount: amount(exp.amountMinor, exp.currency),
      currency: exp.currency,
      narration: joinNote([exp.whatFor, exp.requirementCode ? `Requirement ${exp.requirementCode}` : null, exp.howPaid ? `By ${exp.howPaid}` : null]),
    });
  }
  return keyed.sort((a, b) => a[0].localeCompare(b[0])).map(([, row]) => row);
}

/** accounts.max_rows kept inside the bounds Settings allows (100 to 20,000), whatever is stored. */
export function rowCap(value: number): number {
  return Number.isFinite(value) ? Math.min(20_000, Math.max(100, Math.trunc(value))) : 5000;
}

/** The parts of the sheets chosen only (so nothing else is read). */
export function partsForSheets(parts: AccountsParts, sheets: readonly AccountsSheet[]): AccountsParts {
  return {
    invoices: parts.invoices && sheets.includes("invoices"),
    payments: sheets.includes("payments") ? parts.payments : null,
    expenses: sheets.includes("expenses") ? parts.expenses : null,
    tally: parts.tally,
  };
}
