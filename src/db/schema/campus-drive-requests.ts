/**
 * Campus drive manager for ITIs and colleges (ops.campus_drives). Layer 61 — after core (users, organizations),
 * taxonomy, cv_submissions (12) and training (campus_drives); imports nothing from a later layer.
 *
 * Extends the campus drives of the training module (campus_drives, campus_drive_registrations); it never copies them.
 * 1. campus_drive_requests: an institution asks the office for a drive (institution.drive_requests): trades, expected
 *    students, preferred dates. Staff schedule it (a campus_drives row owned by that institution, driveId) or decline
 *    it with a reason the institution sees.
 * 2. campus_drive_links: per drive, the student sign-up link (/drive/<signed token>, site.campus_drive_signup) and
 *    whether the results were shared with the institution (ops.campus_drive_results).
 * 3. campus_drive_signups: students who registered by the link without an account (People Portal users keep using
 *    campus_drive_registrations). Adults only (18+ confirmed; DPDP Rules 2025, no minors in overseas recruitment).
 *    The result (attended, selected...) is shown to the institution only when the student agreed and staff shared the
 *    results. Staff may turn a sign-up into an applicant (cv_submissions). Cleared by the daily purge
 *    campus_drives.keep_days after the drive.
 */
import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps, tstz } from "./_shared";
import { organizations, users } from "./core";
import { cvSubmissions } from "./cv-submissions";
import { jobCategories } from "./taxonomy";
import { campusDrives } from "./training";

/** requested = waiting for the office · scheduled = a drive was planned (driveId) · declined = the office said no (reason shown) · withdrawn = the institution took it back. */
export const CAMPUS_DRIVE_REQUEST_STATUSES = ["requested", "scheduled", "declined", "withdrawn"] as const;
export type CampusDriveRequestStatus = (typeof CAMPUS_DRIVE_REQUEST_STATUSES)[number];

/** Result of a student who signed up by link (the same words as campus_drive_registrations where they overlap). */
export const CAMPUS_DRIVE_SIGNUP_STATUSES = ["registered", "attended", "absent", "selected", "not_selected", "withdrawn"] as const;
export type CampusDriveSignupStatus = (typeof CAMPUS_DRIVE_SIGNUP_STATUSES)[number];

export const CAMPUS_DRIVE_TRADES_MAX = 300;
export const CAMPUS_DRIVE_NOTES_MAX = 1000;
export const CAMPUS_DRIVE_REASON_MAX = 500;
export const CAMPUS_DRIVE_STUDENTS_MAX = 5000;
export const CAMPUS_SIGNUP_NAME_MAX = 120;
export const CAMPUS_SIGNUP_COURSE_MAX = 120;
export const CAMPUS_SIGNUP_RESULT_NOTE_MAX = 500;

export const campusDriveRequests = pgTable(
  "campus_drive_requests",
  {
    id: pk(),
    /** The institution asking (organizations of type institution). */
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id),
    requestedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Trades or courses of the students, as the institution types them (ITI Welder, Fitter...). */
    trades: text().notNull(),
    studentsExpected: integer().notNull(),
    preferredFrom: date({ mode: "string" }),
    preferredTo: date({ mode: "string" }),
    /** Where the drive can be held (the institution's campus by default). */
    venue: text(),
    notes: text(),
    status: text({ enum: CAMPUS_DRIVE_REQUEST_STATUSES }).notNull().default("requested"),
    /** The drive staff scheduled for this request. */
    driveId: uuid().references(() => campusDrives.id, { onDelete: "set null" }),
    /** Shown to the institution when declined. */
    declineReason: text(),
    decidedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    decidedAt: tstz(),
    ...timestamps,
  },
  (t) => [
    index("campus_drive_requests_org_idx").on(t.organizationId, t.createdAt),
    index("campus_drive_requests_status_idx").on(t.status, t.createdAt),
    index("campus_drive_requests_drive_idx").on(t.driveId),
    index("campus_drive_requests_requested_by_idx").on(t.requestedByUserId),
    index("campus_drive_requests_decided_by_idx").on(t.decidedByUserId),
    check("campus_drive_requests_trades_chk", sql`btrim(${t.trades}) <> '' and char_length(${t.trades}) <= 300`),
    check("campus_drive_requests_students_chk", sql`${t.studentsExpected} between 1 and 5000`),
    check("campus_drive_requests_dates_chk", sql`${t.preferredTo} is null or ${t.preferredFrom} is null or ${t.preferredTo} >= ${t.preferredFrom}`),
    check("campus_drive_requests_venue_chk", sql`${t.venue} is null or char_length(${t.venue}) <= 300`),
    check("campus_drive_requests_notes_chk", sql`${t.notes} is null or char_length(${t.notes}) <= 1000`),
    check("campus_drive_requests_reason_chk", sql`${t.declineReason} is null or char_length(${t.declineReason}) <= 500`),
    check("campus_drive_requests_declined_chk", sql`${t.status} <> 'declined' or (${t.declineReason} is not null and btrim(${t.declineReason}) <> '')`),
  ],
);

export const campusDriveLinks = pgTable(
  "campus_drive_links",
  {
    driveId: uuid()
      .primaryKey()
      .references(() => campusDrives.id, { onDelete: "cascade" }),
    /** Signed-token version of /drive/<token> (src/lib/signed-token.ts, subject = drive id); 0 = never made. Raise it to stop the old link. */
    linkVersion: integer().notNull().default(0),
    linkIssuedAt: tstz(),
    /** Staff can close sign-ups without changing the link (the drive's own status and deadline also close it). */
    signupsOpen: boolean().notNull().default(true),
    /** Set = the institution sees the results of the students who agreed. Cleared to take them back. */
    resultsSharedAt: tstz(),
    resultsSharedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("campus_drive_links_shared_by_idx").on(t.resultsSharedByUserId), check("campus_drive_links_version_chk", sql`${t.linkVersion} >= 0`)],
);

export const campusDriveSignups = pgTable(
  "campus_drive_signups",
  {
    id: pk(),
    driveId: uuid()
      .notNull()
      .references(() => campusDrives.id, { onDelete: "cascade" }),
    fullName: text().notNull(),
    /** E.164 (one sign-up per phone number and drive). */
    phone: text().notNull(),
    jobCategoryId: uuid().references(() => jobCategories.id, { onDelete: "set null" }),
    /** Trade as shown to staff (category name at sign-up, or the typed trade). */
    tradeLabel: text().notNull(),
    /** Course and year as the student types it (ITI Fitter, 2nd year). */
    course: text(),
    /** The student confirmed they are 18 or older (required). */
    adultConfirmed: boolean().notNull(),
    consentToContact: boolean().notNull(),
    /** The student agreed that their result may be shown to their institution. */
    shareResultWithInstitution: boolean().notNull().default(false),
    privacyNoticeVersion: text(),
    locale: text().notNull().default("en"),
    status: text({ enum: CAMPUS_DRIVE_SIGNUP_STATUSES }).notNull().default("registered"),
    /** Short result note staff type (shared with the institution with the result). */
    resultNote: text(),
    resultByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Applicant made from this sign-up by staff. */
    cvSubmissionId: uuid().references(() => cvSubmissions.id, { onDelete: "set null" }),
    ipHash: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("campus_drive_signups_drive_phone_uq").on(t.driveId, t.phone),
    index("campus_drive_signups_drive_status_idx").on(t.driveId, t.status),
    index("campus_drive_signups_category_idx").on(t.jobCategoryId),
    index("campus_drive_signups_result_by_idx").on(t.resultByUserId),
    index("campus_drive_signups_cv_idx").on(t.cvSubmissionId),
    index("campus_drive_signups_created_idx").on(t.createdAt),
    check("campus_drive_signups_name_chk", sql`btrim(${t.fullName}) <> '' and char_length(${t.fullName}) <= 120`),
    check("campus_drive_signups_phone_chk", sql`${t.phone} ~ '^[+][1-9][0-9]{6,14}$'`),
    check("campus_drive_signups_trade_chk", sql`btrim(${t.tradeLabel}) <> '' and char_length(${t.tradeLabel}) <= 120`),
    check("campus_drive_signups_course_chk", sql`${t.course} is null or char_length(${t.course}) <= 120`),
    check("campus_drive_signups_adult_chk", sql`${t.adultConfirmed}`),
    check("campus_drive_signups_consent_chk", sql`${t.consentToContact}`),
    check("campus_drive_signups_locale_chk", sql`${t.locale} in ('en', 'hi', 'te')`),
    check("campus_drive_signups_result_note_chk", sql`${t.resultNote} is null or char_length(${t.resultNote}) <= 500`),
  ],
);

export type CampusDriveRequestRow = typeof campusDriveRequests.$inferSelect;
export type CampusDriveLinkRow = typeof campusDriveLinks.$inferSelect;
export type CampusDriveSignupRow = typeof campusDriveSignups.$inferSelect;
