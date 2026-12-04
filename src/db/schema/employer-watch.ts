/**
 * Employer watch list (internal, staff only). Layer 34 — after cv_submissions (17), operations (9) and candidates (8).
 * Staff flag an employer organisation when workers or staff report a problem. "Watch" shows a warning wherever staff
 * could send workers there; "Do not send" also blocks the staff steps that move workers toward the employer, unless
 * someone who can manage employers allows one requirement or one worker with a reason (employer_watch_allowances).
 * Flags are never edited or deleted: staff clear them with a reason, so the history stays. Never shown to employers,
 * partners, workers or the public; `details` and reasons are never copied into notifications or audit metadata.
 * Help requests and contract checks link here by URL only (/admin/employer-watch/new?cv=…&source=…): no foreign keys
 * to sibling tables.
 */
import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAtOnly, pk, timestamps, tstz } from "./_shared";
import { candidateProfiles } from "./candidates";
import { organizations, users } from "./core";
import { cvSubmissions } from "./cv-submissions";
import { requirementRequests } from "./operations";

/** watch = a warning only; do_not_send = a warning, and the staff steps that move workers forward are blocked. */
export const EMPLOYER_WATCH_LEVELS = ["watch", "do_not_send"] as const;
export type EmployerWatchLevel = (typeof EMPLOYER_WATCH_LEVELS)[number];

export const EMPLOYER_WATCH_REASONS = ["late_pay", "unpaid_wages", "contract_switching", "poor_accommodation", "unsafe_work", "abuse", "other"] as const;
export type EmployerWatchReason = (typeof EMPLOYER_WATCH_REASONS)[number];

/** Where the concern came from: staff (call, visit, news), a worker's safety check-in, or an "I need help" request. */
export const EMPLOYER_WATCH_SOURCES = ["staff", "checkin", "help_request"] as const;
export type EmployerWatchSource = (typeof EMPLOYER_WATCH_SOURCES)[number];

export const employerWatchFlags = pgTable(
  "employer_watch_flags",
  {
    id: pk(),
    /** An employer organisation (companies and travel agencies; organizations.type = "employer", checked by the service). */
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    level: text({ enum: EMPLOYER_WATCH_LEVELS }).notNull(),
    reason: text({ enum: EMPLOYER_WATCH_REASONS }).notNull(),
    /** What happened, in staff words (facts only). Staff only: never in notifications, audit metadata or exports. */
    details: text().notNull(),
    source: text({ enum: EMPLOYER_WATCH_SOURCES }).notNull().default("staff"),
    /** The worker whose report led to the flag (a link for staff, optional). */
    cvSubmissionId: uuid().references(() => cvSubmissions.id, { onDelete: "set null" }),
    flaggedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Set once, with clearReason, when the problem is solved or the flag was a mistake; the row stays as history. */
    clearedAt: tstz(),
    clearedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    clearReason: text(),
    ...timestamps,
  },
  (t) => [
    index("employer_watch_flags_org_idx").on(t.organizationId, t.createdAt),
    // Banners, badges and the do-not-send check read one employer's active flags on many pages.
    index("employer_watch_flags_active_idx").on(t.organizationId, t.level).where(sql`${t.clearedAt} is null`),
    index("employer_watch_flags_cv_idx").on(t.cvSubmissionId),
    index("employer_watch_flags_flagged_by_idx").on(t.flaggedByUserId),
    index("employer_watch_flags_cleared_by_idx").on(t.clearedByUserId),
    check("employer_watch_flags_details_chk", sql`btrim(${t.details}) <> '' and char_length(${t.details}) <= 1000`),
    check("employer_watch_flags_cleared_chk", sql`(${t.clearedAt} is null) = (${t.clearReason} is null)`),
    check("employer_watch_flags_clear_reason_chk", sql`${t.clearReason} is null or (btrim(${t.clearReason}) <> '' and char_length(${t.clearReason}) <= 500)`),
  ],
);

/**
 * "Allow anyway" for a do-not-send flag: one requirement, one worker in the hiring pipeline (candidate profile) or one
 * CV from the Send your CV list may go ahead, with a reason. One row per do-not-send flag active at that moment, so a
 * newer flag needs a new allowance. Removing an allowance keeps the row (revokedAt).
 */
export const employerWatchAllowances = pgTable(
  "employer_watch_allowances",
  {
    id: pk(),
    flagId: uuid()
      .notNull()
      .references(() => employerWatchFlags.id, { onDelete: "cascade" }),
    /** Exactly one subject is set (employer_watch_allowances_subject_chk). FKs are named below: the generated names reach 63+ bytes. */
    requirementId: uuid(),
    candidateId: uuid(),
    cvSubmissionId: uuid(),
    reason: text().notNull(),
    allowedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    revokedAt: tstz(),
    revokedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...createdAtOnly,
  },
  (t) => [
    index("employer_watch_allowances_flag_idx").on(t.flagId),
    // One live allowance per flag and subject. Expression index (docs/SCHEMA_NOTES.md §2, rules 2 and 3): the plain
    // column is written as SQL too; inserts use onConflictDoNothing() without a target.
    uniqueIndex("employer_watch_allowances_live_uq")
      .on(sql`${t.flagId}`, sql`coalesce(${t.requirementId}, ${t.candidateId}, ${t.cvSubmissionId})`)
      .where(sql`${t.revokedAt} is null`),
    index("employer_watch_allowances_requirement_idx").on(t.requirementId),
    index("employer_watch_allowances_candidate_idx").on(t.candidateId),
    index("employer_watch_allowances_cv_idx").on(t.cvSubmissionId),
    index("employer_watch_allowances_allowed_by_idx").on(t.allowedByUserId),
    index("employer_watch_allowances_revoked_by_idx").on(t.revokedByUserId),
    foreignKey({ name: "employer_watch_allowances_requirement_fk", columns: [t.requirementId], foreignColumns: [requirementRequests.id] }).onDelete("cascade"),
    foreignKey({ name: "employer_watch_allowances_candidate_fk", columns: [t.candidateId], foreignColumns: [candidateProfiles.id] }).onDelete("cascade"),
    foreignKey({ name: "employer_watch_allowances_cv_fk", columns: [t.cvSubmissionId], foreignColumns: [cvSubmissions.id] }).onDelete("cascade"),
    check("employer_watch_allowances_subject_chk", sql`num_nonnulls(${t.requirementId}, ${t.candidateId}, ${t.cvSubmissionId}) = 1`),
    check("employer_watch_allowances_reason_chk", sql`btrim(${t.reason}) <> '' and char_length(${t.reason}) <= 500`),
    check("employer_watch_allowances_revoked_chk", sql`${t.revokedByUserId} is null or ${t.revokedAt} is not null`),
  ],
);
