/**
 * Payments by UPI QR (works without a payment gateway). Layer 25.
 * Staff (or the system, for a training fee) create a payment request with an amount in INR; the payer opens
 * /pay/<code>, scans the QR (UPI deep link to the business's UPI ID), pays in any UPI app and types the UTR /
 * transaction reference. Staff check their bank app and confirm, which marks the linked record paid (resume request,
 * training enrolment fee) and makes a receipt (a receipt, not a tax invoice). Never used for placement fees.
 * `code` is random and unguessable: it is the payer's link.
 */
import { sql } from "drizzle-orm";
import { check, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { currencyCode, moneyMinor, pk, timestamps, tstz } from "./_shared";
import { users } from "./core";
import { resumeRequests } from "./resume-requests";
import { currencies } from "./taxonomy";
import { enrolments } from "./training";

export const UPI_PAYMENT_PURPOSES = ["training_fee", "trade_test_fee", "resume_service", "other"] as const;
export type UpiPaymentPurpose = (typeof UPI_PAYMENT_PURPOSES)[number];

/** requested = link sent; submitted = payer says paid (UTR given); confirmed = staff saw the money; cancelled / rejected. */
export const UPI_PAYMENT_STATUSES = ["requested", "submitted", "confirmed", "rejected", "cancelled"] as const;
export type UpiPaymentStatus = (typeof UPI_PAYMENT_STATUSES)[number];

export const upiPayments = pgTable(
  "upi_payments",
  {
    id: pk(),
    /** Random public link code (Crockford, 12 characters). */
    code: text().notNull(),
    /** VSG-RCT-000123 once confirmed (receipt number). */
    receiptNumber: text(),
    purpose: text({ enum: UPI_PAYMENT_PURPOSES }).notNull(),
    description: text().notNull(),
    payerName: text().notNull(),
    payerPhone: text(),
    payerEmail: text(),
    amountMinor: moneyMinor().notNull(),
    currency: currencyCode()
      .notNull()
      .references(() => currencies.code),
    status: text({ enum: UPI_PAYMENT_STATUSES }).notNull().default("requested"),
    /** UPI transaction reference (UTR) typed by the payer. */
    utr: text(),
    submittedAt: tstz(),
    confirmedAt: tstz(),
    confirmedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Shown to the payer when rejected. */
    rejectedReason: text(),
    resumeRequestId: uuid().references(() => resumeRequests.id),
    enrolmentId: uuid().references(() => enrolments.id),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("upi_payments_code_uq").on(t.code),
    uniqueIndex("upi_payments_receipt_uq").on(t.receiptNumber),
    index("upi_payments_status_idx").on(t.status, t.createdAt),
    index("upi_payments_resume_idx").on(t.resumeRequestId),
    index("upi_payments_enrolment_idx").on(t.enrolmentId),
    index("upi_payments_currency_idx").on(t.currency),
    index("upi_payments_confirmed_by_idx").on(t.confirmedByUserId),
    index("upi_payments_created_by_idx").on(t.createdByUserId),
    // One open request per enrolment fee (paying twice is never offered).
    uniqueIndex("upi_payments_open_enrolment_uq").on(t.enrolmentId).where(sql`status in ('requested', 'submitted', 'confirmed') and enrolment_id is not null`),
    check("upi_payments_amount_chk", sql`${t.amountMinor} > 0`),
    check("upi_payments_confirmed_chk", sql`${t.status} <> 'confirmed' or (${t.confirmedAt} is not null and ${t.receiptNumber} is not null)`),
  ],
);
