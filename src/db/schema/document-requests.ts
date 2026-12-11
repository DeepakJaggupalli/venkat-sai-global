/**
 * Document requests (ops.document_requests). Layer 44 — after candidates (8), operations (9, requirement_requests),
 * cv_submissions (17) and core (files, users); imports nothing from a later layer.
 *
 * Staff ask one person (a website CV or a People Portal profile, exactly one) for specific missing documents. The person
 * gets ONE private link (/documents/<signed token>, subject = request id, version = linkVersion) that lists the items in
 * en/hi/te and takes one file per item on a phone without an account; People Portal accounts also see it under
 * /talent/document-requests. Staff review each upload: accepted files are attached the same way existing documents are
 * (cv_submission_documents for a CV, candidate_documents through saveCandidateDocument for a profile); "ask again"
 * soft-deletes the file and stores a reason the person sees.
 *
 * - At most one OPEN request per CV and per profile (partial unique indexes): asking again adds items to it, so a person
 *   only ever has one link.
 * - The link is stateless and signed; it works only while the row is open, unexpired and its linkVersion matches, so
 *   "Stop link" (status stopped) and "New link" (linkVersion + 1) take effect at once. No token is stored.
 * - Item kinds are the CV document kinds (CV_SUBMISSION_DOCUMENT_KINDS, extended in 0019 with experience_letter,
 *   medical_report and police_clearance; text enum, no SQL change). Medical items record accepted / ask again only,
 *   never results. No phone number, message text or link is stored here.
 * - Retention: the daily task deletes closed requests (items cascade) document_requests.keep_days after closedAt and
 *   soft-deletes files of items that were never accepted. Accepted files belong to the CV / profile from then on.
 */
import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, smallint, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import type { Locale } from "@/i18n/config";

import { pk, timestamps, tstz } from "./_shared";
import { candidateDocuments, candidateProfiles } from "./candidates";
import { files, users } from "./core";
import { CV_SUBMISSION_DOCUMENT_KINDS, cvSubmissionDocuments, cvSubmissions } from "./cv-submissions";
import { requirementRequests } from "./operations";

/** open = the link works until expiresAt · completed = every item accepted or not needed · expired = set by the daily task · stopped = staff stopped the link. */
export const DOCUMENT_REQUEST_STATUSES = ["open", "completed", "expired", "stopped"] as const;
export type DocumentRequestStatus = (typeof DOCUMENT_REQUEST_STATUSES)[number];

/** Language of the link page and the WhatsApp text (the People Portal languages). */
export const DOCUMENT_REQUEST_LANGUAGES = ["en", "hi", "te"] as const satisfies readonly Locale[];
export type DocumentRequestLanguage = (typeof DOCUMENT_REQUEST_LANGUAGES)[number];

/** What can be asked for: the CV document kinds, so an accepted file attaches to the CV without mapping. */
export const DOCUMENT_REQUEST_ITEM_KINDS = CV_SUBMISSION_DOCUMENT_KINDS;
export type DocumentRequestItemKind = (typeof DOCUMENT_REQUEST_ITEM_KINDS)[number];

/** needed = waiting for the person · uploaded = waiting for staff · accepted = attached · ask_again = returned with a reason · not_needed = staff dropped it. */
export const DOCUMENT_REQUEST_ITEM_STATUSES = ["needed", "uploaded", "accepted", "ask_again", "not_needed"] as const;
export type DocumentRequestItemStatus = (typeof DOCUMENT_REQUEST_ITEM_STATUSES)[number];

export const documentRequests = pgTable(
  "document_requests",
  {
    id: pk(),
    /** VSG-DRQ-000123 — nextCode("DRQ"); shown to the person and in WhatsApp texts. */
    code: text().notNull(),
    /** Exactly one: the website CV or the People Portal profile asked. */
    cvSubmissionId: uuid().references(() => cvSubmissions.id, { onDelete: "cascade" }),
    candidateId: uuid().references(() => candidateProfiles.id, { onDelete: "cascade" }),
    /** The requirement the request was made for (bulk from a requirement's shortlists), if any. */
    requirementId: uuid().references(() => requirementRequests.id, { onDelete: "set null" }),
    language: text({ enum: DOCUMENT_REQUEST_LANGUAGES }).notNull().default("en"),
    /** Optional note shown to the person on the link page (never staff remarks). */
    noteToPerson: text(),
    status: text({ enum: DOCUMENT_REQUEST_STATUSES }).notNull().default("open"),
    /** Signed into the link; "New link" adds one so every earlier link stops working. */
    linkVersion: smallint().notNull().default(1),
    /** The link stops working after this (document_requests.link_days from creation, extended when items are added or a new link is made). */
    expiresAt: tstz().notNull(),
    /** WhatsApp chats staff opened for this request (logged route); reminders are counted separately. */
    firstSentAt: tstz(),
    lastSentAt: tstz(),
    lastSentByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    sentCount: smallint().notNull().default(0),
    /** Reminders given (staff WhatsApp reminder or the daily in-app reminder to an account), at most document_requests.max_reminders. */
    reminderCount: smallint().notNull().default(0),
    lastReminderAt: tstz(),
    /** Last time the person opened the link page (written at most once an hour). */
    lastOpenedAt: tstz(),
    lastUploadAt: tstz(),
    /** Set with every status other than open; closedByUserId null = the daily task (expiry) or no staff member. */
    closedAt: tstz(),
    closedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("document_requests_code_uq").on(t.code),
    // One open request (one link) per person.
    uniqueIndex("document_requests_open_cv_uq").on(t.cvSubmissionId).where(sql`${t.status} = 'open' and ${t.cvSubmissionId} is not null`),
    uniqueIndex("document_requests_open_candidate_uq").on(t.candidateId).where(sql`${t.status} = 'open' and ${t.candidateId} is not null`),
    // Full indexes: these serve the foreign keys (the partial unique indexes above cannot).
    index("document_requests_cv_idx").on(t.cvSubmissionId, t.createdAt),
    index("document_requests_candidate_idx").on(t.candidateId, t.createdAt),
    index("document_requests_requirement_idx").on(t.requirementId),
    index("document_requests_open_idx").on(t.expiresAt).where(sql`${t.status} = 'open'`),
    index("document_requests_closed_idx").on(t.closedAt).where(sql`${t.closedAt} is not null`),
    index("document_requests_created_by_idx").on(t.createdByUserId),
    index("document_requests_last_sent_by_idx").on(t.lastSentByUserId),
    index("document_requests_closed_by_idx").on(t.closedByUserId),
    check("document_requests_person_chk", sql`num_nonnulls(${t.cvSubmissionId}, ${t.candidateId}) = 1`),
    check("document_requests_note_chk", sql`${t.noteToPerson} is null or (btrim(${t.noteToPerson}) <> '' and char_length(${t.noteToPerson}) <= 300)`),
    check("document_requests_code_chk", sql`btrim(${t.code}) <> ''`),
    check(
      "document_requests_counts_chk",
      sql`${t.linkVersion} between 1 and 1000 and ${t.sentCount} between 0 and 1000 and ${t.reminderCount} between 0 and 50`,
    ),
    check("document_requests_closed_chk", sql`(${t.status} = 'open') = (${t.closedAt} is null)`),
  ],
);

/** One document asked for. One file per item; certificates / licences / "other" may be asked several times with different titles. */
export const documentRequestItems = pgTable(
  "document_request_items",
  {
    id: pk(),
    requestId: uuid()
      .notNull()
      .references(() => documentRequests.id, { onDelete: "cascade" }),
    /** Order on the link page, from 1. */
    position: smallint().notNull(),
    kind: text({ enum: DOCUMENT_REQUEST_ITEM_KINDS }).notNull(),
    /** Staff wording shown with the kind ("ITI welder certificate"); required for "other". Shown as typed, in every language. */
    title: text(),
    status: text({ enum: DOCUMENT_REQUEST_ITEM_STATUSES }).notNull().default("needed"),
    /**
     * The upload waiting for review, or the accepted file. Purpose cv_submission_document (CV, no owner) or
     * candidate_document (profile, owner = the candidate's user). Private, sensitive, malware-scanned by the files module.
     * No action on delete: files are soft-deleted and purged, never hard-deleted while referenced.
     */
    fileId: uuid().references(() => files.id),
    uploadedAt: tstz(),
    /** Uploads ever made for this item (abuse limit, checked in the service). */
    uploadCount: smallint().notNull().default(0),
    /** Shown to the person while status is ask_again ("The photo is blurred"); never internal notes. */
    askAgainReason: text(),
    reviewedAt: tstz(),
    reviewedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Where the accepted file was attached (one of the two, by the request's subject). */
    cvSubmissionDocumentId: uuid(),
    candidateDocumentId: uuid(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("document_request_items_position_uq").on(t.requestId, t.position),
    // The same kind and title cannot be asked twice in one request (expression index: all parts are SQL, SCHEMA_NOTES §2 rule 3).
    uniqueIndex("document_request_items_kind_uq").on(sql`${t.requestId}`, sql`${t.kind}`, sql`coalesce(lower(${t.title}), '')`),
    index("document_request_items_file_idx").on(t.fileId),
    // Staff review queue (oldest upload first).
    index("document_request_items_review_idx").on(t.uploadedAt).where(sql`${t.status} = 'uploaded'`),
    index("document_request_items_reviewed_by_idx").on(t.reviewedByUserId),
    index("document_request_items_cv_doc_idx").on(t.cvSubmissionDocumentId),
    index("document_request_items_candidate_doc_idx").on(t.candidateDocumentId),
    // Named: the generated names would exceed PostgreSQL's 63-byte identifier limit.
    foreignKey({ name: "document_request_items_cv_document_fk", columns: [t.cvSubmissionDocumentId], foreignColumns: [cvSubmissionDocuments.id] }).onDelete("set null"),
    foreignKey({ name: "document_request_items_candidate_document_fk", columns: [t.candidateDocumentId], foreignColumns: [candidateDocuments.id] }).onDelete("set null"),
    check("document_request_items_position_chk", sql`${t.position} between 1 and 20`),
    check(
      "document_request_items_title_chk",
      sql`(${t.title} is null or (btrim(${t.title}) <> '' and char_length(${t.title}) <= 80)) and (${t.kind} <> 'other' or ${t.title} is not null)`,
    ),
    check("document_request_items_file_chk", sql`${t.status} not in ('uploaded', 'accepted') or ${t.fileId} is not null`),
    check(
      "document_request_items_reason_chk",
      sql`(${t.status} = 'ask_again') = (${t.askAgainReason} is not null) and (${t.askAgainReason} is null or (btrim(${t.askAgainReason}) <> '' and char_length(${t.askAgainReason}) <= 300))`,
    ),
    check("document_request_items_upload_count_chk", sql`${t.uploadCount} between 0 and 20`),
    check("document_request_items_attached_chk", sql`num_nonnulls(${t.cvSubmissionDocumentId}, ${t.candidateDocumentId}) <= 1`),
  ],
);
