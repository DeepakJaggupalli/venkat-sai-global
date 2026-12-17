/**
 * Office expense book (commercial.office_expenses). Layer 57 — after core (files, users) and taxonomy (currencies);
 * imports nothing from a later layer.
 *
 * The office's own running costs and its petty cash box, not tied to a client requirement: rent, electricity, internet
 * and phone, staff travel, printing, repairs and so on, plus money put into the petty cash box. Money spent for one
 * client requirement is recorded on that requirement instead (requirement_costs: costs and profit), so it is never
 * counted twice. Totals are per currency per month: amounts in different currencies are never added, compared or
 * converted. Payments from workers never appear here (candidates never pay placement fees).
 *
 * Confidential business data: only staff with commercial.office_expenses (the owner by default; no standard role has
 * it) read or write it; never shown to employers, partners or workers. Entries are business records: removed with
 * `deletedAt` (audited), never hard-deleted. The receipt is a private file (purpose office_expense_receipt).
 */
import { sql } from "drizzle-orm";
import { check, date, index, pgTable, text, uuid } from "drizzle-orm/pg-core";

import { currencyCode, moneyMinor, pk, timestamps, tstz } from "./_shared";
import { files, users } from "./core";
import { currencies } from "./taxonomy";

/** expense = money paid out · petty_cash_in = cash put into the petty cash box (no category, no payee). */
export const OFFICE_EXPENSE_KINDS = ["expense", "petty_cash_in"] as const;
export type OfficeExpenseKind = (typeof OFFICE_EXPENSE_KINDS)[number];

/** What the money was spent on (labels in src/modules/office-expenses). Client-requirement costs are not here. */
export const OFFICE_EXPENSE_CATEGORIES = [
  "rent",
  "electricity_water",
  "internet_phone",
  "staff_travel",
  "printing_stationery",
  "office_supplies",
  "repairs_maintenance",
  "advertising",
  "government_fees",
  "bank_charges",
  "refreshments",
  "other",
] as const;
export type OfficeExpenseCategory = (typeof OFFICE_EXPENSE_CATEGORIES)[number];

/** How it was paid. petty_cash = from the petty cash box (counts against its balance). */
export const OFFICE_EXPENSE_METHODS = ["petty_cash", "cash", "bank_transfer", "upi", "card", "cheque"] as const;
export type OfficeExpenseMethod = (typeof OFFICE_EXPENSE_METHODS)[number];

export const OFFICE_EXPENSE_PAID_TO_MAX = 120;
export const OFFICE_EXPENSE_NOTE_MAX = 500;

export const officeExpenses = pgTable(
  "office_expenses",
  {
    id: pk(),
    kind: text({ enum: OFFICE_EXPENSE_KINDS }).notNull().default("expense"),
    /** Required for an expense, null for money put into the petty cash box (CHECK). */
    category: text({ enum: OFFICE_EXPENSE_CATEGORIES }),
    /** Required for an expense, null for money put into the petty cash box (CHECK). */
    method: text({ enum: OFFICE_EXPENSE_METHODS }),
    amountMinor: moneyMinor().notNull(),
    currency: currencyCode()
      .notNull()
      .references(() => currencies.code),
    /** Calendar date the money was paid or put in ('YYYY-MM-DD', office time zone). */
    spentOn: date({ mode: "string" }).notNull(),
    /** Who was paid, as on the bill ("Building owner", "APEPDCL", "Airtel"). Required for an expense. */
    paidTo: text(),
    /** Owner only. Never personal data of workers. */
    note: text(),
    /** Bill or receipt (purpose office_expense_receipt: private, sensitive). Evidence: kept while referenced (no action). */
    receiptFileId: uuid().references(() => files.id),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Removed by the owner: no longer counts anywhere; the row stays for the audit trail. */
    deletedAt: tstz(),
    ...timestamps,
  },
  (t) => [
    // Month lists and monthly totals per currency.
    index("office_expenses_spent_on_idx").on(t.spentOn).where(sql`${t.deletedAt} is null`),
    index("office_expenses_currency_idx").on(t.currency),
    index("office_expenses_receipt_file_idx").on(t.receiptFileId),
    index("office_expenses_created_by_idx").on(t.createdByUserId),
    index("office_expenses_updated_by_idx").on(t.updatedByUserId),
    check("office_expenses_amount_chk", sql`${t.amountMinor} > 0`),
    check(
      "office_expenses_kind_fields_chk",
      sql`(${t.kind} = 'expense' and ${t.category} is not null and ${t.method} is not null and ${t.paidTo} is not null) or (${t.kind} = 'petty_cash_in' and ${t.category} is null and ${t.method} is null)`,
    ),
    check("office_expenses_paid_to_chk", sql`${t.paidTo} is null or (btrim(${t.paidTo}) <> '' and char_length(${t.paidTo}) <= 120)`),
    check("office_expenses_note_chk", sql`${t.note} is null or char_length(${t.note}) <= 500`),
  ],
);

export type OfficeExpenseRow = typeof officeExpenses.$inferSelect;
