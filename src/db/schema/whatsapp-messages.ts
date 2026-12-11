/**
 * WhatsApp message templates and "send to many". Layer 38 — after candidates (8), cv_submissions (17), bookings (21)
 * and core (users); imports nothing from a later layer.
 *
 * Staff keep a small library of WhatsApp texts in English, Hindi and Telugu with {placeholders} ({name}, {job},
 * {date}, {venue}...). Six standard templates live in code (src/i18n/messages/<locale>/worker-whatsapp.json, keys
 * builtin.<key>): a row with `builtInKey` holds the office's own wording of one of them (a null body = the standard
 * wording of that language); rows without it are the office's own templates.
 * "Send to many": staff pick people (requirement or poster matches, an employer shortlist, the bookings of a test,
 * training or interview slot, returning workers, the Applicants list filters, an earlier batch, or one CV), a template
 * and a language, and work through a queue of WhatsApp click-to-chat links (wa.me), marking each person sent or
 * skipped. Nothing is sent automatically. The batch keeps a copy of the template text in its language and the values
 * shared by every message (`sharedValues`: job, country, date, time, venue, link, note); per-person values (first name,
 * trade, reference, the private upload or entry-pass link) are filled in only when a chat is opened, so no finished
 * message, phone number or private link is stored.
 * Phone numbers are never stored here: a recipient points at the CV, profile or booking, and `phoneHash`
 * (hmacToken(E.164 number, "whatsapp-phone")) finds duplicates, recent messages, opt-outs and the contact history of one
 * number. whatsapp_opt_outs keeps only that hash and a masked number, so an opt-out outlives the CV it came from.
 * Retention: the daily whatsapp_batches.daily task closes batches left open for 14 days and deletes batches (with their
 * recipients, which are the contact history) whatsapp_batches.keep_days after creation. Recipients cascade with the CV,
 * profile or booking they point at. Opt-outs stay until staff remove one because the person asked to hear from us again.
 */
import { sql } from "drizzle-orm";
import { boolean, check, index, jsonb, pgTable, smallint, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import type { Locale } from "@/i18n/config";

import { emptyJsonObject, pk, timestamps, tstz } from "./_shared";
import { slotBookings } from "./bookings";
import { candidateProfiles } from "./candidates";
import { users } from "./core";
import { cvSubmissions } from "./cv-submissions";

/** The standard templates (texts: worker-whatsapp catalogue `builtin.<key>`; titles and purposes: src/modules/whatsapp-batches/rules.ts). */
export const WHATSAPP_BUILT_IN_TEMPLATES = ["interview_invite", "trade_test_reminder", "documents_needed", "medical_visa_update", "ticket_ready", "job_alert"] as const;
export type WhatsappBuiltInTemplate = (typeof WHATSAPP_BUILT_IN_TEMPLATES)[number];

/**
 * update = about the person's own application, booking or travel · job_alert = a new opening (the STOP line is added;
 * job-alert opt-outs, WhatsApp job-alert preferences and the under-18 rule apply).
 */
export const WHATSAPP_TEMPLATE_PURPOSES = ["update", "job_alert"] as const;
export type WhatsappTemplatePurpose = (typeof WHATSAPP_TEMPLATE_PURPOSES)[number];

/** Message languages: the People Portal languages. */
export const WHATSAPP_LANGUAGES = ["en", "hi", "te"] as const satisfies readonly Locale[];
export type WhatsappLanguage = (typeof WHATSAPP_LANGUAGES)[number];

export const whatsappTemplates = pgTable(
  "whatsapp_templates",
  {
    id: pk(),
    /** Set = the office's wording of a standard template (at most one row per key); null = the office's own template. */
    builtInKey: text({ enum: WHATSAPP_BUILT_IN_TEMPLATES }),
    /** Own templates only (admin English, e.g. "Walk-in interview Saturday"); standard ones take the title from code. */
    title: text(),
    /** Own templates only; standard ones take the purpose from code. */
    purpose: text({ enum: WHATSAPP_TEMPLATE_PURPOSES }),
    /**
     * Text with {placeholders}, at most 1000 characters. Standard template: null = the standard wording of that
     * language. Own template: English is required; a null Hindi or Telugu text = not offered in that language.
     */
    bodyEn: text(),
    bodyHi: text(),
    bodyTe: text(),
    /** false = hidden from the template picker (standard ones too); batches already made keep their copy. Own templates are archived, never deleted. */
    isActive: boolean().notNull().default(true),
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("whatsapp_templates_built_in_uq").on(t.builtInKey).where(sql`${t.builtInKey} is not null`),
    index("whatsapp_templates_updated_by_idx").on(t.updatedByUserId),
    check(
      "whatsapp_templates_kind_chk",
      sql`(${t.builtInKey} is not null and ${t.title} is null and ${t.purpose} is null) or (${t.builtInKey} is null and ${t.title} is not null and ${t.purpose} is not null and ${t.bodyEn} is not null)`,
    ),
    check("whatsapp_templates_title_chk", sql`${t.title} is null or (btrim(${t.title}) <> '' and char_length(${t.title}) <= 80)`),
    check(
      "whatsapp_templates_body_chk",
      sql`(${t.bodyEn} is null or (btrim(${t.bodyEn}) <> '' and char_length(${t.bodyEn}) <= 1000)) and (${t.bodyHi} is null or (btrim(${t.bodyHi}) <> '' and char_length(${t.bodyHi}) <= 1000)) and (${t.bodyTe} is null or (btrim(${t.bodyTe}) <> '' and char_length(${t.bodyTe}) <= 1000))`,
    ),
  ],
);

/**
 * Where the people of a batch came from. sourceId: requirement_requests (requirement), cms_entries (poster),
 * employer_shortlists (shortlist), booking_slots (slot), whatsapp_batches (batch) or cv_submissions (cv); null for
 * returning workers and the Applicants list filters.
 */
export const WHATSAPP_BATCH_SOURCES = ["requirement", "poster", "shortlist", "slot", "returning", "cv_filter", "batch", "cv"] as const;
export type WhatsappBatchSource = (typeof WHATSAPP_BATCH_SOURCES)[number];

/** open = being worked through · closed = staff closed it, or the daily task did after 14 days. */
export const WHATSAPP_BATCH_STATUSES = ["open", "closed"] as const;
export type WhatsappBatchStatus = (typeof WHATSAPP_BATCH_STATUSES)[number];

/** Why a person in the source was left out when the batch was made (the batch keeps counts only). */
export const WHATSAPP_EXCLUSION_REASONS = ["opted_out", "no_phone", "duplicate", "recently_sent", "minor"] as const;
export type WhatsappExclusionReason = (typeof WHATSAPP_EXCLUSION_REASONS)[number];

/**
 * Values shared by every message of a batch (createBatchSchema: job, country, date, time and venue at most 200
 * characters, note 300, link an https address on our own website). Never personal data: every recipient gets them.
 */
export type WhatsappBatchValues = Partial<Record<"job" | "country" | "date" | "time" | "venue" | "link" | "note", string>>;
export type WhatsappBatchExcluded = Partial<Record<WhatsappExclusionReason, number>>;

export const whatsappBatches = pgTable(
  "whatsapp_batches",
  {
    id: pk(),
    /** "Job alert · REQ-000123 · 12 Dec" (prefilled, editable). */
    title: text().notNull(),
    /** The office's own template used, or null with builtInKey set for a standard one. */
    templateId: uuid().references(() => whatsappTemplates.id, { onDelete: "set null" }),
    builtInKey: text({ enum: WHATSAPP_BUILT_IN_TEMPLATES }),
    /** Template title when the batch was made (the history keeps it after renames). */
    templateTitle: text().notNull(),
    purpose: text({ enum: WHATSAPP_TEMPLATE_PURPOSES }).notNull(),
    language: text({ enum: WHATSAPP_LANGUAGES }).notNull(),
    /** The template text in `language` when the batch was made, {placeholders} unfilled (no personal data). */
    body: text().notNull(),
    /** Values shared by every message of the batch (no personal data). */
    sharedValues: jsonb().$type<WhatsappBatchValues>().notNull().default(emptyJsonObject),
    sourceKind: text({ enum: WHATSAPP_BATCH_SOURCES }).notNull(),
    /** No foreign key: informational (the link to it shows "not found" once the source is gone). */
    sourceId: uuid(),
    /** "REQ-000123 · Welders for Dubai", "Applicants: Welder, Visa stage" (staff display). */
    sourceLabel: text().notNull(),
    /** People left out when the batch was made, by reason. */
    excluded: jsonb().$type<WhatsappBatchExcluded>().notNull().default(emptyJsonObject),
    status: text({ enum: WHATSAPP_BATCH_STATUSES }).notNull().default("open"),
    closedAt: tstz(),
    /** null = closed by the daily task. */
    closedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("whatsapp_batches_status_idx").on(t.status, t.createdAt),
    index("whatsapp_batches_created_idx").on(t.createdAt),
    index("whatsapp_batches_template_idx").on(t.templateId),
    index("whatsapp_batches_source_idx").on(t.sourceKind, t.sourceId),
    index("whatsapp_batches_closed_by_idx").on(t.closedByUserId),
    index("whatsapp_batches_created_by_idx").on(t.createdByUserId),
    check("whatsapp_batches_template_chk", sql`${t.templateId} is null or ${t.builtInKey} is null`),
    check("whatsapp_batches_title_chk", sql`btrim(${t.title}) <> '' and char_length(${t.title}) <= 120`),
    check("whatsapp_batches_template_title_chk", sql`btrim(${t.templateTitle}) <> '' and char_length(${t.templateTitle}) <= 80`),
    check("whatsapp_batches_body_chk", sql`btrim(${t.body}) <> '' and char_length(${t.body}) <= 1000`),
    check("whatsapp_batches_source_label_chk", sql`btrim(${t.sourceLabel}) <> '' and char_length(${t.sourceLabel}) <= 160`),
    check("whatsapp_batches_source_chk", sql`(${t.sourceKind} in ('returning', 'cv_filter')) = (${t.sourceId} is null)`),
    check("whatsapp_batches_closed_chk", sql`(${t.status} = 'closed') = (${t.closedAt} is not null)`),
  ],
);

/** to_send = waiting · sent = a staff member sent it in WhatsApp · skipped = not sent (skipReason says why). */
export const WHATSAPP_RECIPIENT_STATUSES = ["to_send", "sent", "skipped"] as const;
export type WhatsappRecipientStatus = (typeof WHATSAPP_RECIPIENT_STATUSES)[number];

/** no_whatsapp = the number has no WhatsApp · wrong_number and opted_out also put the number on whatsapp_opt_outs · not_needed · other. */
export const WHATSAPP_SKIP_REASONS = ["no_whatsapp", "wrong_number", "opted_out", "not_needed", "other"] as const;
export type WhatsappSkipReason = (typeof WHATSAPP_SKIP_REASONS)[number];

/**
 * One person in a batch. Sent rows are the contact history of the number (CV page card, "sent recently" check). The
 * phone number and the finished text are never stored: the number is read from the CV, profile or booking when the
 * chat opens (logged), and the text is rendered then.
 */
export const whatsappBatchRecipients = pgTable(
  "whatsapp_batch_recipients",
  {
    id: pk(),
    batchId: uuid()
      .notNull()
      .references(() => whatsappBatches.id, { onDelete: "cascade" }),
    /** Exactly one: the CV, the People Portal profile or the booking the person came from. */
    cvSubmissionId: uuid().references(() => cvSubmissions.id, { onDelete: "cascade" }),
    candidateId: uuid().references(() => candidateProfiles.id, { onDelete: "cascade" }),
    slotBookingId: uuid().references(() => slotBookings.id, { onDelete: "cascade" }),
    /** Queue order from 1. */
    position: smallint().notNull(),
    /** hmacToken(E.164 number, "whatsapp-phone") when the batch was made. */
    phoneHash: text().notNull(),
    status: text({ enum: WHATSAPP_RECIPIENT_STATUSES }).notNull().default("to_send"),
    skipReason: text({ enum: WHATSAPP_SKIP_REASONS }),
    /** First time a staff member opened the chat (every opening is also in the data-access log). */
    openedAt: tstz(),
    openedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** When it was marked sent or skipped, and by whom. */
    doneAt: tstz(),
    doneByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    // The leading column of the (batch, position) unique index serves the batch foreign key.
    uniqueIndex("whatsapp_batch_recipients_position_uq").on(t.batchId, t.position),
    uniqueIndex("whatsapp_batch_recipients_phone_uq").on(t.batchId, t.phoneHash),
    index("whatsapp_batch_recipients_cv_idx").on(t.cvSubmissionId),
    index("whatsapp_batch_recipients_candidate_idx").on(t.candidateId),
    index("whatsapp_batch_recipients_booking_idx").on(t.slotBookingId),
    // Contact history of a number and the "sent recently" check.
    index("whatsapp_batch_recipients_history_idx").on(t.phoneHash, t.doneAt).where(sql`${t.status} = 'sent'`),
    // Chats opened per staff member per office day (whatsapp_batches.daily_opens_per_staff).
    index("whatsapp_batch_recipients_opened_by_idx").on(t.openedByUserId, t.openedAt),
    index("whatsapp_batch_recipients_done_by_idx").on(t.doneByUserId),
    check("whatsapp_batch_recipients_person_chk", sql`num_nonnulls(${t.cvSubmissionId}, ${t.candidateId}, ${t.slotBookingId}) = 1`),
    check("whatsapp_batch_recipients_position_chk", sql`${t.position} between 1 and 500`),
    check("whatsapp_batch_recipients_skip_chk", sql`(${t.status} = 'skipped') = (${t.skipReason} is not null)`),
    check("whatsapp_batch_recipients_done_chk", sql`(${t.status} = 'to_send') = (${t.doneAt} is null)`),
  ],
);

/**
 * all = no WhatsApp messages from the send-to-many queue or the one-tap button on requirement matches · job_alerts =
 * no job alerts (updates about the person's own application, booking or travel still go). Calls are not affected.
 */
export const WHATSAPP_OPT_OUT_SCOPES = ["all", "job_alerts"] as const;
export type WhatsappOptOutScope = (typeof WHATSAPP_OPT_OUT_SCOPES)[number];

/** replied_stop = replied STOP (or similar) on WhatsApp · asked = asked staff by phone or in person · wrong_number = the number is not this person's. */
export const WHATSAPP_OPT_OUT_REASONS = ["replied_stop", "asked", "wrong_number"] as const;
export type WhatsappOptOutReason = (typeof WHATSAPP_OPT_OUT_REASONS)[number];

/** Numbers that must not get WhatsApp messages from staff tools. One row per number; the number itself is never stored. */
export const whatsappOptOuts = pgTable(
  "whatsapp_opt_outs",
  {
    id: pk(),
    /** hmacToken(E.164 number, "whatsapp-phone"). */
    phoneHash: text().notNull(),
    /** maskPhone() of the number when it was recorded ("+91 ******3210"), for the staff list. */
    phoneMasked: text().notNull(),
    scope: text({ enum: WHATSAPP_OPT_OUT_SCOPES }).notNull(),
    reason: text({ enum: WHATSAPP_OPT_OUT_REASONS }).notNull(),
    recordedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("whatsapp_opt_outs_phone_uq").on(t.phoneHash),
    index("whatsapp_opt_outs_created_idx").on(t.createdAt),
    index("whatsapp_opt_outs_recorded_by_idx").on(t.recordedByUserId),
    check("whatsapp_opt_outs_masked_chk", sql`btrim(${t.phoneMasked}) <> '' and char_length(${t.phoneMasked}) <= 24`),
    check("whatsapp_opt_outs_wrong_number_chk", sql`${t.reason} <> 'wrong_number' or ${t.scope} = 'all'`),
  ],
);
