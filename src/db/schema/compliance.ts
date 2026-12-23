/**
 * Compliance tracker (ops.compliance, ops.emigrate_permissions). Layer 67 — after core (files, users), taxonomy
 * (currencies), operations (requirement_requests, layer 9) and employer_papers (32); imports nothing from a later layer.
 *
 * Two registers, both typed by the owner or staff from the papers they hold; nothing is seeded, assumed or fetched:
 *  - emigrate_permissions: per workforce requirement, the eMigrate demand / permission as recorded (demand reference,
 *    permission number, validity, approved worker count, optionally the demand letter kept in Employer papers).
 *    Workers cleared against it are counted from the emigration steps already recorded (never stored here).
 *  - compliance_items: the company's own dates (registration renewal, GST filing, trade licence, insurance, bank
 *    guarantee, anything else) with the date the owner set, how early to remind, an optional repeat, the reference
 *    number and an official link typed by the owner. Done items of a repeating kind make the next one (service).
 * Legal rules are never stated by the system: due dates and links come from the owner. Reminders are staff digests
 * (in-app + email); `alertedFor` / `overdueAlertedFor` / `expiryAlertedFor` hold the date each alert was sent for, so
 * a changed date is watched again without any reset (same pattern as employer_papers).
 * Staff only: never shown to employers, partners or workers. Removed with `deletedAt` (audited), never hard-deleted.
 */
import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, integer, pgTable, smallint, text, uuid } from "drizzle-orm/pg-core";

import { currencyCode, moneyMinor, pk, timestamps, tstz } from "./_shared";
import { files, users } from "./core";
import { employerPapers } from "./employer-papers";
import { requirementRequests } from "./operations";
import { currencies } from "./taxonomy";

/** applied = sent on eMigrate, waiting · approved = permission given · rejected · cancelled (expired is derived from validUntil). */
export const EMIGRATE_PERMISSION_STATUSES = ["applied", "approved", "rejected", "cancelled"] as const;
export type EmigratePermissionStatus = (typeof EMIGRATE_PERMISSION_STATUSES)[number];

/** Kinds of company compliance dates (labels in src/modules/compliance). */
export const COMPLIANCE_ITEM_KINDS = ["registration_renewal", "gst", "trade_licence", "insurance", "bank_guarantee", "other"] as const;
export type ComplianceItemKind = (typeof COMPLIANCE_ITEM_KINDS)[number];

/** open = still to do · done = finished on doneOn · not_needed = staff decided it does not apply this time. */
export const COMPLIANCE_ITEM_STATUSES = ["open", "done", "not_needed"] as const;
export type ComplianceItemStatus = (typeof COMPLIANCE_ITEM_STATUSES)[number];

/** When marked done, a repeating item makes the next one this much later (the owner can change its date). */
export const COMPLIANCE_REPEATS = ["none", "monthly", "quarterly", "yearly"] as const;
export type ComplianceRepeat = (typeof COMPLIANCE_REPEATS)[number];

export const COMPLIANCE_TITLE_MAX = 160;
export const COMPLIANCE_REFERENCE_MAX = 80;
export const COMPLIANCE_NOTES_MAX = 1000;

export const emigratePermissions = pgTable(
  "emigrate_permissions",
  {
    id: pk(),
    requirementId: uuid()
      .notNull()
      .references(() => requirementRequests.id, { onDelete: "cascade" }),
    /** Demand reference on eMigrate, as shown there. */
    demandReference: text().notNull(),
    /** Permission number once given. */
    permissionNumber: text(),
    status: text({ enum: EMIGRATE_PERMISSION_STATUSES }).notNull().default("applied"),
    appliedOn: date({ mode: "string" }),
    approvedOn: date({ mode: "string" }),
    /** Last day the permission is valid, as recorded. */
    validUntil: date({ mode: "string" }),
    /** Workers the permission allows. */
    approvedWorkers: integer(),
    /** The demand letter kept in Employer papers, when staff link it. */
    employerPaperId: uuid().references(() => employerPapers.id, { onDelete: "set null" }),
    /** Scan of the permission (files purpose employer_paper, private). Files are only soft-deleted (no action). */
    fileId: uuid().references(() => files.id),
    /** Expiry date the "expires soon" alert was last sent for. */
    expiryAlertedFor: date({ mode: "string" }),
    /** Staff only. */
    notes: text(),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    deletedAt: tstz(),
    ...timestamps,
  },
  (t) => [
    index("emigrate_permissions_requirement_idx").on(t.requirementId, t.createdAt),
    index("emigrate_permissions_paper_idx").on(t.employerPaperId),
    index("emigrate_permissions_file_idx").on(t.fileId),
    index("emigrate_permissions_created_by_idx").on(t.createdByUserId),
    index("emigrate_permissions_updated_by_idx").on(t.updatedByUserId),
    // Daily expiry digest.
    index("emigrate_permissions_valid_until_idx").on(t.validUntil).where(sql`${t.deletedAt} is null and ${t.status} = 'approved'`),
    check("emigrate_permissions_demand_chk", sql`btrim(${t.demandReference}) <> '' and char_length(${t.demandReference}) <= 80`),
    check("emigrate_permissions_number_chk", sql`${t.permissionNumber} is null or (btrim(${t.permissionNumber}) <> '' and char_length(${t.permissionNumber}) <= 80)`),
    check("emigrate_permissions_workers_chk", sql`${t.approvedWorkers} is null or ${t.approvedWorkers} between 1 and 10000`),
    check("emigrate_permissions_dates_chk", sql`${t.approvedOn} is null or ${t.appliedOn} is null or ${t.approvedOn} >= ${t.appliedOn}`),
    check("emigrate_permissions_valid_chk", sql`${t.validUntil} is null or ${t.approvedOn} is null or ${t.validUntil} >= ${t.approvedOn}`),
    check("emigrate_permissions_notes_chk", sql`${t.notes} is null or char_length(${t.notes}) <= 1000`),
  ],
);

export const complianceItems = pgTable(
  "compliance_items",
  {
    id: pk(),
    kind: text({ enum: COMPLIANCE_ITEM_KINDS }).notNull(),
    /** "RA licence renewal", "GSTR-3B for November", "Trade licence 2027". */
    title: text().notNull(),
    /** Certificate, policy, return or guarantee number as printed. */
    reference: text(),
    /** Issuing office or insurer / bank, as printed. */
    authority: text(),
    /** The date the owner set (deadline or expiry). */
    dueOn: date({ mode: "string" }).notNull(),
    /** Days before dueOn to start reminding; null = the compliance.remind_days setting. */
    remindDaysBefore: smallint(),
    repeat: text({ enum: COMPLIANCE_REPEATS }).notNull().default("none"),
    status: text({ enum: COMPLIANCE_ITEM_STATUSES }).notNull().default("open"),
    doneOn: date({ mode: "string" }),
    doneByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Amount where one applies (bank guarantee, fee paid), with its currency; never added across currencies. */
    amountMinor: moneyMinor(),
    currency: currencyCode().references(() => currencies.code),
    /** Proof or certificate (files purpose compliance_document, private). Files are only soft-deleted (no action). */
    fileId: uuid().references(() => files.id),
    /** Official page for this item, typed by the owner (https only). */
    officialUrl: text(),
    /** Staff member who handles it (gets the reminders too). */
    ownerUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** The item a repeat was made from. FK: compliance_items_previous_fk (set null). */
    previousItemId: uuid(),
    /** dueOn the "coming up" reminder was last sent for. */
    alertedFor: date({ mode: "string" }),
    /** dueOn the "overdue" reminder was last sent for. */
    overdueAlertedFor: date({ mode: "string" }),
    notes: text(),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    deletedAt: tstz(),
    ...timestamps,
  },
  (t) => [
    index("compliance_items_due_idx").on(t.dueOn).where(sql`${t.deletedAt} is null and ${t.status} = 'open'`),
    index("compliance_items_kind_idx").on(t.kind, t.dueOn),
    index("compliance_items_done_by_idx").on(t.doneByUserId),
    index("compliance_items_currency_idx").on(t.currency),
    index("compliance_items_file_idx").on(t.fileId),
    index("compliance_items_owner_idx").on(t.ownerUserId),
    index("compliance_items_previous_idx").on(t.previousItemId),
    index("compliance_items_created_by_idx").on(t.createdByUserId),
    index("compliance_items_updated_by_idx").on(t.updatedByUserId),
    foreignKey({ name: "compliance_items_previous_fk", columns: [t.previousItemId], foreignColumns: [t.id] }).onDelete("set null"),
    check("compliance_items_title_chk", sql`btrim(${t.title}) <> '' and char_length(${t.title}) <= 160`),
    check(
      "compliance_items_text_chk",
      sql`(${t.reference} is null or char_length(${t.reference}) <= 80) and (${t.authority} is null or char_length(${t.authority}) <= 120) and (${t.notes} is null or char_length(${t.notes}) <= 1000)`,
    ),
    check("compliance_items_remind_chk", sql`${t.remindDaysBefore} is null or ${t.remindDaysBefore} between 0 and 365`),
    check("compliance_items_done_chk", sql`(${t.status} = 'done') = (${t.doneOn} is not null)`),
    check("compliance_items_amount_chk", sql`(${t.amountMinor} is null) = (${t.currency} is null) and coalesce(${t.amountMinor}, 0) >= 0`),
    check("compliance_items_url_chk", sql`${t.officialUrl} is null or (${t.officialUrl} ~ '^https://' and char_length(${t.officialUrl}) <= 500)`),
    check("compliance_items_previous_chk", sql`${t.previousItemId} is null or ${t.previousItemId} <> ${t.id}`),
  ],
);
