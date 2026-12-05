/**
 * Shortlist links for employers. Layer 36 — after operations (requirement_requests, 9), candidates (8), core (files,
 * users) and cv_submissions (17); imports nothing from a later layer.
 *
 * Staff pick people for a client requirement (CV submissions or candidate profiles) and send the employer a private
 * signed link (/shortlist/<token>, no login). The page shows one card per person: name or initials, trade, an
 * experience summary and a Venkat Sai assessment note written by staff, approved skill videos and a watermarked PDF
 * (a profile sheet; for trusted employers also a CV copy without contact details and certificates). The employer marks
 * each person Interview, Maybe or Not suitable with an optional note; staff see the answers on the requirement and are
 * notified. Contact details, passport pages, photos and CV codes are never shared through a shortlist.
 *
 * The link is a signed token (src/lib/signed-token.ts, purpose "employer-shortlist", subject = shortlist id) whose
 * version must equal `linkVersion`: sharing again or stopping the link adds one, so every older copy stops working.
 * Access also ends at `expiresAt`, when the requirement closes, and while the switch ops.employer_shortlists is off.
 * Privacy: staff confirm per person that the worker agreed to be put forward to this employer (consent evidence on the
 * item) before the link can be shared. Employer notes are staff only, never shown to workers. Opens and downloads are
 * recorded in employer_shortlist_events (pseudonymous ipHash only) and in the data-access log of each person.
 */
import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, integer, pgTable, smallint, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAtOnly, pk, timestamps, tstz } from "./_shared";
import { candidateProfiles } from "./candidates";
import { files, users } from "./core";
import { cvSubmissions } from "./cv-submissions";
import { requirementRequests } from "./operations";

/** draft = never shared · shared = link issued (expired is derived from expiresAt) · stopped = staff stopped the link. */
export const EMPLOYER_SHORTLIST_STATUSES = ["draft", "shared", "stopped"] as const;
export type EmployerShortlistStatus = (typeof EMPLOYER_SHORTLIST_STATUSES)[number];

/**
 * initials = initials and a one-page profile sheet · full = full names and the CV pack. "full" is allowed only for a
 * trusted employer (verified organisation, or a current demand letter / power of attorney on the requirement) and is
 * checked again on every view: when the employer is no longer trusted the page falls back to initials.
 */
export const EMPLOYER_SHORTLIST_DETAIL_LEVELS = ["initials", "full"] as const;
export type EmployerShortlistDetailLevel = (typeof EMPLOYER_SHORTLIST_DETAIL_LEVELS)[number];

export const EMPLOYER_SHORTLIST_DECISIONS = ["interview", "maybe", "not_suitable"] as const;
export type EmployerShortlistDecision = (typeof EMPLOYER_SHORTLIST_DECISIONS)[number];

/** How staff know the worker agrees to be put forward: they applied for this job, or said yes on a call, on WhatsApp or at the office. */
export const SHORTLIST_CONSENT_METHODS = ["applied", "phone", "whatsapp", "in_person"] as const;
export type ShortlistConsentMethod = (typeof SHORTLIST_CONSENT_METHODS)[number];

export const EMPLOYER_SHORTLIST_EVENT_KINDS = ["opened", "pack_downloaded", "answered"] as const;
export type EmployerShortlistEventKind = (typeof EMPLOYER_SHORTLIST_EVENT_KINDS)[number];

export const employerShortlists = pgTable(
  "employer_shortlists",
  {
    id: pk(),
    /** VSG-SHL-000123 — nextCode("SHL"); the reference the employer quotes. */
    code: text().notNull(),
    requirementId: uuid()
      .notNull()
      .references(() => requirementRequests.id, { onDelete: "cascade" }),
    /** Staff name for the batch ("TIG welders, first batch"); the page title the employer sees. */
    title: text().notNull(),
    /** Short note to the employer at the top of the page (optional; no worker contact details). */
    messageToEmployer: text(),
    status: text({ enum: EMPLOYER_SHORTLIST_STATUSES }).notNull().default("draft"),
    detailLevel: text({ enum: EMPLOYER_SHORTLIST_DETAIL_LEVELS }).notNull().default("initials"),
    /** Signed-token version; 0 = never shared. */
    linkVersion: integer().notNull().default(0),
    /** When the current link was issued (whole seconds): the token itself stops working 90 days later. */
    linkIssuedAt: tstz(),
    /** The link works until then; staff can extend it up to the token's own limit without changing the link. */
    expiresAt: tstz(),
    sharedAt: tstz(),
    sharedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    stoppedAt: tstz(),
    stoppedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Who answered on the employer side, as typed (optional). */
    respondentName: text(),
    respondentRole: text(),
    lastOpenedAt: tstz(),
    lastAnsweredAt: tstz(),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("employer_shortlists_code_uq").on(t.code),
    index("employer_shortlists_requirement_idx").on(t.requirementId, t.createdAt),
    index("employer_shortlists_shared_by_idx").on(t.sharedByUserId),
    index("employer_shortlists_stopped_by_idx").on(t.stoppedByUserId),
    index("employer_shortlists_created_by_idx").on(t.createdByUserId),
    check("employer_shortlists_title_chk", sql`btrim(${t.title}) <> '' and char_length(${t.title}) <= 120`),
    check("employer_shortlists_message_chk", sql`${t.messageToEmployer} is null or char_length(${t.messageToEmployer}) <= 1000`),
    check("employer_shortlists_link_version_chk", sql`${t.linkVersion} >= 0`),
    check(
      "employer_shortlists_shared_chk",
      sql`${t.status} = 'draft' or (${t.linkVersion} > 0 and ${t.sharedAt} is not null and ${t.linkIssuedAt} is not null and ${t.expiresAt} is not null)`,
    ),
    check("employer_shortlists_stopped_chk", sql`${t.status} <> 'stopped' or ${t.stoppedAt} is not null`),
    check(
      "employer_shortlists_respondent_chk",
      sql`(${t.respondentName} is null or char_length(${t.respondentName}) <= 120) and (${t.respondentRole} is null or char_length(${t.respondentRole}) <= 120)`,
    ),
  ],
);

/**
 * One person on a shortlist: a CV submission or a candidate profile (exactly one). `number` is "Candidate 3" for the
 * employer (given when added, never reused in the shortlist). Card texts are written by staff and must never hold
 * contact details. Answers (decision, employerNote) come from the employer through the link.
 */
export const employerShortlistItems = pgTable(
  "employer_shortlist_items",
  {
    id: pk(),
    shortlistId: uuid()
      .notNull()
      .references(() => employerShortlists.id, { onDelete: "cascade" }),
    cvSubmissionId: uuid().references(() => cvSubmissions.id, { onDelete: "cascade" }),
    candidateId: uuid().references(() => candidateProfiles.id, { onDelete: "cascade" }),
    number: smallint().notNull(),
    /** Trade as shown to the employer (copied from the CV or profile when added, editable). */
    trade: text().notNull(),
    /** Years abroad and in India, countries, main work (staff words). */
    experienceSummary: text(),
    /** Venkat Sai assessment summary (always shown as a Venkat Sai assessment, never as an accredited certification). */
    assessmentNote: text(),
    /** Certificates and licences go into the CV pack (full detail level only). */
    includeDocuments: boolean().notNull().default(true),
    /** CV copy with phone, email, address and passport number removed by staff (purpose shortlist_cv). Kept while referenced (no action). */
    cvCopyFileId: uuid().references(() => files.id),
    consentMethod: text({ enum: SHORTLIST_CONSENT_METHODS }),
    consentAt: tstz(),
    consentByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    decision: text({ enum: EMPLOYER_SHORTLIST_DECISIONS }),
    /** The employer's note on this person. Staff only: never shown to the worker. */
    employerNote: text(),
    decidedAt: tstz(),
    addedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("employer_shortlist_items_number_uq").on(t.shortlistId, t.number),
    uniqueIndex("employer_shortlist_items_cv_uq").on(t.shortlistId, t.cvSubmissionId).where(sql`${t.cvSubmissionId} is not null`),
    uniqueIndex("employer_shortlist_items_candidate_uq").on(t.shortlistId, t.candidateId).where(sql`${t.candidateId} is not null`),
    index("employer_shortlist_items_cv_idx").on(t.cvSubmissionId),
    index("employer_shortlist_items_candidate_idx").on(t.candidateId),
    index("employer_shortlist_items_cv_copy_file_idx").on(t.cvCopyFileId),
    index("employer_shortlist_items_consent_by_idx").on(t.consentByUserId),
    index("employer_shortlist_items_added_by_idx").on(t.addedByUserId),
    check("employer_shortlist_items_owner_chk", sql`(${t.cvSubmissionId} is null) <> (${t.candidateId} is null)`),
    check("employer_shortlist_items_number_chk", sql`${t.number} between 1 and 999`),
    check("employer_shortlist_items_trade_chk", sql`btrim(${t.trade}) <> '' and char_length(${t.trade}) <= 80`),
    check("employer_shortlist_items_experience_chk", sql`${t.experienceSummary} is null or char_length(${t.experienceSummary}) <= 300`),
    check("employer_shortlist_items_assessment_chk", sql`${t.assessmentNote} is null or char_length(${t.assessmentNote}) <= 300`),
    check("employer_shortlist_items_consent_chk", sql`(${t.consentMethod} is null) = (${t.consentAt} is null)`),
    check("employer_shortlist_items_note_chk", sql`${t.employerNote} is null or char_length(${t.employerNote}) <= 500`),
    check("employer_shortlist_items_decided_chk", sql`${t.decision} is null or ${t.decidedAt} is not null`),
  ],
);

/**
 * What happened on a shared link: opened (at most once per 30 minutes per ipHash; link-preview bots are not counted),
 * a person's PDF downloaded, answers sent. Pseudonymous (hashIp only, never the raw IP or the user agent).
 */
export const employerShortlistEvents = pgTable(
  "employer_shortlist_events",
  {
    id: pk(),
    shortlistId: uuid().notNull(),
    /** The person whose PDF was downloaded (pack_downloaded only; null once that person is removed). */
    itemId: uuid(),
    kind: text({ enum: EMPLOYER_SHORTLIST_EVENT_KINDS }).notNull(),
    ipHash: text(),
    ...createdAtOnly,
  },
  (t) => [
    index("employer_shortlist_events_shortlist_idx").on(t.shortlistId, t.createdAt),
    index("employer_shortlist_events_item_idx").on(t.itemId),
    // Explicit names: the generated ones exceed PostgreSQL's 63-character identifier limit.
    foreignKey({ name: "employer_shortlist_events_shortlist_fk", columns: [t.shortlistId], foreignColumns: [employerShortlists.id] }).onDelete("cascade"),
    foreignKey({ name: "employer_shortlist_events_item_fk", columns: [t.itemId], foreignColumns: [employerShortlistItems.id] }).onDelete("set null"),
  ],
);
