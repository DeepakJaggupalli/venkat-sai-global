/**
 * Costs and profit per requirement. Layer 33 — after operations (requirement_requests, layer 9) and commercial
 * (invoices, layer 13); imports nothing from a later layer.
 *
 * Finance staff record what the office paid for a client requirement (advertising, trade test, travel, visa processing,
 * medical, documents, accommodation, other), with an optional receipt, and count the invoices sent for it. Profit is the
 * amount invoiced before tax minus the costs, for each currency: amounts in different currencies are never added,
 * compared or converted. Payments from workers (training or trade test fees, resume service) never count.
 *
 * Confidential business data: staff with commercial.reports read it, commercial.payments writes it; never shown to
 * employers, partners or workers. Costs are business records: removed with `deletedAt` (audited), never hard-deleted.
 */
import { sql } from "drizzle-orm";
import { check, date, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAtOnly, currencyCode, moneyMinor, pk, timestamps, tstz } from "./_shared";
import { invoices } from "./commercial";
import { files, users } from "./core";
import { requirementRequests } from "./operations";
import { currencies } from "./taxonomy";

/** What the money was spent on (labels in src/modules/requirement-costs/labels.ts). */
export const REQUIREMENT_COST_CATEGORIES = ["advertising", "trade_test", "travel", "visa_processing", "medical", "documents", "accommodation", "other"] as const;
export type RequirementCostCategory = (typeof REQUIREMENT_COST_CATEGORIES)[number];

export const requirementCosts = pgTable(
  "requirement_costs",
  {
    id: pk(),
    /** Business record: a requirement with costs cannot be deleted (no action). */
    requirementId: uuid()
      .notNull()
      .references(() => requirementRequests.id),
    category: text({ enum: REQUIREMENT_COST_CATEGORIES }).notNull(),
    amountMinor: moneyMinor().notNull(),
    currency: currencyCode()
      .notNull()
      .references(() => currencies.code),
    /** Calendar date the money was paid ('YYYY-MM-DD'). */
    spentOn: date({ mode: "string" }).notNull(),
    /** Who was paid, as on the bill ("Facebook ads", "Apollo Clinic", "IndiGo"). */
    paidTo: text().notNull(),
    /** Staff only. */
    note: text(),
    /** Bill or receipt (purpose cost_receipt: private, sensitive). Evidence: kept while referenced (no action). */
    receiptFileId: uuid().references(() => files.id),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Removed by staff: no longer counts anywhere; the row stays for the audit trail. */
    deletedAt: tstz(),
    ...timestamps,
  },
  (t) => [
    index("requirement_costs_requirement_idx").on(t.requirementId, t.spentOn),
    // Period scans of the profit report.
    index("requirement_costs_spent_on_idx").on(t.spentOn).where(sql`${t.deletedAt} is null`),
    index("requirement_costs_currency_idx").on(t.currency),
    index("requirement_costs_receipt_file_idx").on(t.receiptFileId),
    index("requirement_costs_created_by_idx").on(t.createdByUserId),
    check("requirement_costs_amount_chk", sql`${t.amountMinor} > 0`),
    check("requirement_costs_paid_to_chk", sql`btrim(${t.paidTo}) <> '' and char_length(${t.paidTo}) <= 120`),
    check("requirement_costs_note_chk", sql`${t.note} is null or char_length(${t.note}) <= 500`),
  ],
);

/**
 * Invoices counted towards a requirement's revenue. An invoice counts for at most one requirement; credit notes against
 * it count with it (invoices.originalInvoiceId). The service accepts only issued invoices (not drafts, void invoices or
 * credit notes) to an employer organisation: the requirement's own organisation or, for a requirement from the public
 * form (no organisation), one organisation for all of its invoices.
 */
export const requirementInvoices = pgTable(
  "requirement_invoices",
  {
    id: pk(),
    requirementId: uuid()
      .notNull()
      .references(() => requirementRequests.id, { onDelete: "cascade" }),
    invoiceId: uuid()
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    linkedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...createdAtOnly,
  },
  (t) => [
    // An invoice counts for one requirement only; also serves the invoice foreign key.
    uniqueIndex("requirement_invoices_invoice_uq").on(t.invoiceId),
    index("requirement_invoices_requirement_idx").on(t.requirementId),
    index("requirement_invoices_linked_by_idx").on(t.linkedByUserId),
  ],
);
