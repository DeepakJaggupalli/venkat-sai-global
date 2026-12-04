/**
 * Employer papers per workforce requirement (job opening): the demand letter, power of attorney and employment
 * contract the employer sends, and any other paper staff need to keep with the requirement. One row per paper, each
 * with its scan (files, purpose employer_paper), reference number, dates and attestation. Layer 32 — after operations
 * (requirement_requests) and core (files, users).
 * Staff only: requirements.view reads, requirements.manage changes. Never shown to employers, partners or candidates.
 * The daily employer_papers.expiry_alerts task tells staff about papers that expire within the days set in Settings
 * (Recruitment: employer_papers.expiry_warning_days) and about papers that have just expired. expiryAlertedFor /
 * expiredAlertedFor hold the expiry date each alert was sent for, so a renewed paper (new expiry date) is watched again
 * without any reset.
 */
import { sql } from "drizzle-orm";
import { check, date, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps } from "./_shared";
import { files, users } from "./core";
import { requirementRequests } from "./operations";

export const EMPLOYER_PAPER_KINDS = ["demand_letter", "power_of_attorney", "employment_contract", "other"] as const;
export type EmployerPaperKind = (typeof EMPLOYER_PAPER_KINDS)[number];

/** Attestation as recorded by staff (the stamp of an embassy, consulate or other authority on the paper). */
export const EMPLOYER_PAPER_ATTESTATION_STATUSES = ["pending", "attested", "not_required"] as const;
export type EmployerPaperAttestationStatus = (typeof EMPLOYER_PAPER_ATTESTATION_STATUSES)[number];

export const employerPapers = pgTable(
  "employer_papers",
  {
    id: pk(),
    requirementId: uuid()
      .notNull()
      .references(() => requirementRequests.id, { onDelete: "cascade" }),
    kind: text({ enum: EMPLOYER_PAPER_KINDS }).notNull(),
    /** Short name, e.g. "Contract for TIG welders". Required for kind "other". */
    title: text(),
    /** The scan (purpose employer_paper, private). Replacing it soft-deletes the previous file. Files are only soft-deleted (no action). */
    fileId: uuid()
      .notNull()
      .references(() => files.id),
    /** Number printed on the paper. */
    referenceNumber: text(),
    issuedOn: date({ mode: "string" }),
    /** Null = no expiry date on the paper. */
    expiresOn: date({ mode: "string" }),
    attestationStatus: text({ enum: EMPLOYER_PAPER_ATTESTATION_STATUSES }).notNull().default("pending"),
    attestedOn: date({ mode: "string" }),
    /** Staff only. */
    notes: text(),
    /** Expiry date the "expires soon" alert was sent for (null = not sent). */
    expiryAlertedFor: date({ mode: "string" }),
    /** Expiry date the "has expired" alert was sent for (null = not sent). */
    expiredAlertedFor: date({ mode: "string" }),
    /** Staff member who uploaded the current file. */
    uploadedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("employer_papers_requirement_idx").on(t.requirementId, t.kind),
    // One paper per file: deleting or replacing a paper soft-deletes its file, which must never break another paper.
    uniqueIndex("employer_papers_file_uq").on(t.fileId),
    index("employer_papers_uploaded_by_idx").on(t.uploadedByUserId),
    index("employer_papers_expiry_idx").on(t.expiresOn),
    check("employer_papers_title_chk", sql`${t.title} is null or (btrim(${t.title}) <> '' and char_length(${t.title}) <= 120)`),
    check("employer_papers_other_title_chk", sql`${t.kind} <> 'other' or ${t.title} is not null`),
    check("employer_papers_reference_chk", sql`${t.referenceNumber} is null or (btrim(${t.referenceNumber}) <> '' and char_length(${t.referenceNumber}) <= 80)`),
    check("employer_papers_notes_chk", sql`${t.notes} is null or char_length(${t.notes}) <= 1000`),
    check("employer_papers_dates_chk", sql`${t.issuedOn} is null or ${t.expiresOn} is null or ${t.expiresOn} >= ${t.issuedOn}`),
    check(
      "employer_papers_attested_chk",
      sql`${t.attestedOn} is null or (${t.attestationStatus} = 'attested' and (${t.issuedOn} is null or ${t.attestedOn} >= ${t.issuedOn}))`,
    ),
  ],
);
