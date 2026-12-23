/**
 * Quotations and service agreements for employers (commercial.quotes). Layer 66 — after core (files, organizations,
 * users), taxonomy (currencies), operations (requirement_requests and requirement_lines, layer 9), commercial
 * (invoices, layer 13) and employers (employer_contracts); imports nothing from a later layer.
 *
 * Staff write a quote for a workforce requirement: a fee per worker for each trade (or a fixed amount) in ONE currency,
 * the validity date, payment terms, an optional advance and replacement period, and the terms text. The employer reads
 * it on a private link (/quote/<token>, signed token whose version must equal `linkVersion`) or in the Employer Portal
 * and accepts it online: name + email, confirmed with a one-time code sent to that email (only the HMAC of the code is
 * stored here, with its expiry and tries), or by an Employer Portal member with billing permission (the session is the
 * confirmation). Accepted quotes are frozen: staff then make the service agreement (an employer_contracts row, terms
 * copied from the quote) and the advance invoice (a draft in the invoice editor) from it; nothing is issued
 * automatically, and the requirement's own status is changed by staff as before.
 *
 * Money: integer minor units of `currency` (never assumed, never converted or added across currencies). Taxes are
 * never invented: `taxNote` is typed by staff and the invoice applies the tax rates administered in the database.
 * Workers are never charged: a quote is always to an employer. Confidential business data: staff with commercial
 * permissions and the employer's own billing members only, never partners or workers. Business records: quotes are
 * withdrawn, never deleted once sent (drafts may be deleted).
 */
import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, integer, pgTable, smallint, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { currencyCode, moneyMinor, pk, timestamps, tstz } from "./_shared";
import { invoices } from "./commercial";
import { organizations, users } from "./core";
import { employerContracts } from "./employers";
import { requirementLines, requirementRequests } from "./operations";
import { currencies } from "./taxonomy";

/**
 * draft = being written (never seen by the employer) · sent = link issued (expired is derived from validUntil) ·
 * accepted = the employer accepted (frozen) · declined = the employer said no (with a reason) · withdrawn = staff took
 * it back (a new quote may replace it).
 */
export const EMPLOYER_QUOTE_STATUSES = ["draft", "sent", "accepted", "declined", "withdrawn"] as const;
export type EmployerQuoteStatus = (typeof EMPLOYER_QUOTE_STATUSES)[number];

/** How the employer accepted: the private link with an email code, or signed in to the Employer Portal. */
export const EMPLOYER_QUOTE_ACCEPT_VIA = ["link", "portal"] as const;
export type EmployerQuoteAcceptVia = (typeof EMPLOYER_QUOTE_ACCEPT_VIA)[number];

/** per_worker = fee for each worker (workers x unit amount) · fixed = one amount (e.g. a mobilisation charge). */
export const EMPLOYER_QUOTE_LINE_KINDS = ["per_worker", "fixed"] as const;
export type EmployerQuoteLineKind = (typeof EMPLOYER_QUOTE_LINE_KINDS)[number];

export const EMPLOYER_QUOTE_TITLE_MAX = 160;
export const EMPLOYER_QUOTE_TERMS_MAX = 4000;
export const EMPLOYER_QUOTE_NOTE_MAX = 300;
export const EMPLOYER_QUOTE_NAME_MAX = 120;
export const EMPLOYER_QUOTE_LINE_LABEL_MAX = 160;
export const EMPLOYER_QUOTE_MAX_LINES = 20;

export const employerQuotes = pgTable(
  "employer_quotes",
  {
    id: pk(),
    /** VSG-QTE-000123 — nextCode("QTE"). Shown to the employer. */
    code: text().notNull(),
    /** Business record: a requirement with quotes cannot be deleted (no action). */
    requirementId: uuid()
      .notNull()
      .references(() => requirementRequests.id),
    /** The requirement's organisation when the quote was made (null for a public-form requirement without one). */
    organizationId: uuid().references(() => organizations.id),
    /** The quote this one replaces (a revised quote after a decline or a withdrawal). */
    replacesQuoteId: uuid(),
    title: text().notNull(),
    status: text({ enum: EMPLOYER_QUOTE_STATUSES }).notNull().default("draft"),
    /** One currency for the whole quote (ISO-4217). */
    currency: currencyCode()
      .notNull()
      .references(() => currencies.code),
    /** Sum of the lines, kept by the service on every save (same currency). */
    totalMinor: moneyMinor().notNull().default(0),
    /** Last day the employer can accept (calendar date at the office). */
    validUntil: date({ mode: "string" }).notNull(),
    /** Days from invoice date to due date. */
    paymentTermsDays: smallint(),
    /** Advance invoiced on acceptance, in basis points of the total (2500 = 25%); null = no advance. */
    advanceBasisPoints: integer(),
    /** Free replacement period after joining, in days; null = not offered. */
    replacementDays: smallint(),
    /** Terms and conditions as shown to the employer (plain text). */
    terms: text(),
    /** Tax wording typed by staff ("GST extra as applicable at invoice"); the system never states a rate itself. */
    taxNote: text(),
    /** Who the quote is addressed to (the requirement contact unless staff typed another). */
    recipientName: text(),
    /** Lower-cased. The acceptance code is sent only to this address. */
    recipientEmail: text(),
    /** Signed-token version; 0 = never shared. "Share again" and "Stop link" add one. */
    linkVersion: integer().notNull().default(0),
    linkIssuedAt: tstz(),
    sentAt: tstz(),
    sentByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    lastViewedAt: tstz(),
    /** HMAC of the current one-time acceptance code (never the code), with its expiry and the wrong tries so far. */
    acceptCodeHash: text(),
    acceptCodeExpiresAt: tstz(),
    acceptCodeTries: smallint().notNull().default(0),
    acceptCodeSentAt: tstz(),
    acceptedVia: text({ enum: EMPLOYER_QUOTE_ACCEPT_VIA }),
    /** Name and email typed by the person who accepted (portal: the member's own). */
    acceptedName: text(),
    acceptedEmail: text(),
    acceptedDesignation: text(),
    acceptedAt: tstz(),
    /** Employer Portal member who accepted (null for the link). */
    acceptedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** hmac of the accepting IP (evidence), never the raw IP. */
    acceptIpHash: text(),
    declinedAt: tstz(),
    declineReason: text(),
    withdrawnAt: tstz(),
    withdrawnByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Service agreement made from the accepted quote (commercial.quote_agreements). */
    contractId: uuid().references(() => employerContracts.id, { onDelete: "set null" }),
    /** Advance invoice (draft or issued) made from the accepted quote (commercial.quote_invoices). */
    advanceInvoiceId: uuid().references(() => invoices.id, { onDelete: "set null" }),
    /** Staff only. Never shown to the employer. */
    internalNote: text(),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("employer_quotes_code_uq").on(t.code),
    index("employer_quotes_requirement_idx").on(t.requirementId, t.createdAt),
    index("employer_quotes_org_idx").on(t.organizationId, t.status),
    index("employer_quotes_status_idx").on(t.status, t.validUntil),
    index("employer_quotes_currency_idx").on(t.currency),
    index("employer_quotes_replaces_idx").on(t.replacesQuoteId),
    index("employer_quotes_sent_by_idx").on(t.sentByUserId),
    index("employer_quotes_accepted_by_idx").on(t.acceptedByUserId),
    index("employer_quotes_withdrawn_by_idx").on(t.withdrawnByUserId),
    index("employer_quotes_contract_idx").on(t.contractId),
    index("employer_quotes_invoice_idx").on(t.advanceInvoiceId),
    index("employer_quotes_created_by_idx").on(t.createdByUserId),
    // At most one accepted quote per requirement.
    uniqueIndex("employer_quotes_one_accepted_uq").on(t.requirementId).where(sql`${t.status} = 'accepted'`),
    foreignKey({ name: "employer_quotes_replaces_fk", columns: [t.replacesQuoteId], foreignColumns: [t.id] }).onDelete("set null"),
    check("employer_quotes_replaces_chk", sql`${t.replacesQuoteId} is null or ${t.replacesQuoteId} <> ${t.id}`),
    check("employer_quotes_title_chk", sql`btrim(${t.title}) <> '' and char_length(${t.title}) <= 160`),
    check("employer_quotes_total_chk", sql`${t.totalMinor} >= 0`),
    check("employer_quotes_payment_terms_chk", sql`${t.paymentTermsDays} is null or ${t.paymentTermsDays} between 0 and 365`),
    check("employer_quotes_advance_chk", sql`${t.advanceBasisPoints} is null or ${t.advanceBasisPoints} between 1 and 10000`),
    check("employer_quotes_replacement_chk", sql`${t.replacementDays} is null or ${t.replacementDays} between 1 and 730`),
    check(
      "employer_quotes_text_chk",
      sql`(${t.terms} is null or char_length(${t.terms}) <= 4000) and (${t.taxNote} is null or char_length(${t.taxNote}) <= 300) and (${t.internalNote} is null or char_length(${t.internalNote}) <= 1000) and (${t.declineReason} is null or char_length(${t.declineReason}) <= 500)`,
    ),
    check(
      "employer_quotes_people_chk",
      sql`(${t.recipientName} is null or char_length(${t.recipientName}) <= 120) and (${t.acceptedName} is null or char_length(${t.acceptedName}) <= 120) and (${t.acceptedDesignation} is null or char_length(${t.acceptedDesignation}) <= 120)`,
    ),
    check("employer_quotes_email_chk", sql`(${t.recipientEmail} is null or ${t.recipientEmail} = lower(${t.recipientEmail})) and (${t.acceptedEmail} is null or ${t.acceptedEmail} = lower(${t.acceptedEmail}))`),
    check("employer_quotes_link_version_chk", sql`${t.linkVersion} >= 0`),
    check("employer_quotes_code_tries_chk", sql`${t.acceptCodeTries} between 0 and 20`),
    check("employer_quotes_code_chk", sql`(${t.acceptCodeHash} is null) = (${t.acceptCodeExpiresAt} is null)`),
    check("employer_quotes_sent_chk", sql`${t.status} = 'draft' or (${t.sentAt} is not null and ${t.linkVersion} > 0)`),
    check(
      "employer_quotes_accepted_chk",
      sql`(${t.status} = 'accepted') = (${t.acceptedAt} is not null) and (${t.acceptedAt} is null or (${t.acceptedVia} is not null and ${t.acceptedName} is not null and ${t.acceptedEmail} is not null))`,
    ),
    check("employer_quotes_portal_chk", sql`${t.acceptedVia} is distinct from 'portal' or ${t.acceptedByUserId} is not null`),
    check("employer_quotes_declined_chk", sql`(${t.status} = 'declined') = (${t.declinedAt} is not null)`),
    check("employer_quotes_withdrawn_chk", sql`(${t.status} = 'withdrawn') = (${t.withdrawnAt} is not null)`),
  ],
);

/** One line of a quote: a trade with its workers and fee per worker, or a fixed amount. Same currency as the quote. */
export const employerQuoteLines = pgTable(
  "employer_quote_lines",
  {
    id: pk(),
    quoteId: uuid()
      .notNull()
      .references(() => employerQuotes.id, { onDelete: "cascade" }),
    /** The requirement's trade line this fee is for (optional; the label is kept if the line is removed). */
    requirementLineId: uuid().references(() => requirementLines.id, { onDelete: "set null" }),
    kind: text({ enum: EMPLOYER_QUOTE_LINE_KINDS }).notNull().default("per_worker"),
    /** "TIG welder service fee", "Trade test arrangement". */
    label: text().notNull(),
    /** Workers counted (per_worker only). */
    workers: integer(),
    /** Fee per worker (per_worker) or the fixed amount, in minor units of the quote's currency. */
    unitAmountMinor: moneyMinor().notNull(),
    /** workers x unit (per_worker) or unit (fixed), kept by the service. */
    amountMinor: moneyMinor().notNull(),
    sortOrder: smallint().notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index("employer_quote_lines_quote_idx").on(t.quoteId, t.sortOrder),
    index("employer_quote_lines_requirement_line_idx").on(t.requirementLineId),
    check("employer_quote_lines_label_chk", sql`btrim(${t.label}) <> '' and char_length(${t.label}) <= 160`),
    check("employer_quote_lines_amount_chk", sql`${t.unitAmountMinor} >= 0 and ${t.amountMinor} >= 0`),
    check(
      "employer_quote_lines_workers_chk",
      sql`(${t.kind} = 'per_worker' and ${t.workers} is not null and ${t.workers} between 1 and 10000) or (${t.kind} = 'fixed' and ${t.workers} is null)`,
    ),
  ],
);
