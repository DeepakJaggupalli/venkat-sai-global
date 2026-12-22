/**
 * Duplicate finder and merge for Applicants and CVs (ops.duplicate_finder, ops.duplicate_merge). Layer 63, after
 * core (users) and cv_submissions (12); imports nothing from a later layer.
 *
 * The finder groups CVs that share a phone number, an email or a passport (blind index only). Staff compare two CVs
 * side by side and either keep them apart (cv_duplicate_dismissals: the pair is not offered again) or merge them:
 * the kept CV takes the records linked to the other one, and the other CV is hidden from the lists
 * (cv_submissions.merged_into_id). Every merge stores exactly which linked rows moved and which fields changed, so it
 * can be undone until undo_until (duplicates.undo_days). A daily task then marks it final. Nothing is deleted by a
 * merge: privacy erasure of the person still removes both CVs.
 */
import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAtOnly, emptyJsonObject, pk, timestamps, tstz } from "./_shared";
import { users } from "./core";
import { cvSubmissions } from "./cv-submissions";

/** merged = can still be undone (until undo_until) · undone = reversed · final = the undo window is over. */
export const CV_MERGE_STATUSES = ["merged", "undone", "final"] as const;
export type CvMergeStatus = (typeof CV_MERGE_STATUSES)[number];

/** What the two CVs had in common (passport = the blind index matched; the number itself is never stored here). */
export const CV_MERGE_MATCH_FIELDS = ["phone", "email", "passport"] as const;
export type CvMergeMatchField = (typeof CV_MERGE_MATCH_FIELDS)[number];

export const CV_MERGE_NOTES_MAX = 500;
export const CV_DUPLICATE_DISMISS_REASON_MAX = 300;

/** Linked rows moved to the kept CV, by "<table>.<column>" (database names): row ids, so undo moves exactly those back. */
export type CvMergeMovedRows = Record<string, string[]>;
/** Previous values of the fields the merge changed, per CV (column name -> value before the merge). */
export type CvMergeFieldChanges = { kept?: Record<string, unknown>; merged?: Record<string, unknown> };

export const cvMerges = pgTable(
  "cv_merges",
  {
    id: pk(),
    keptCvSubmissionId: uuid()
      .notNull()
      .references(() => cvSubmissions.id, { onDelete: "cascade" }),
    mergedCvSubmissionId: uuid()
      .notNull()
      .references(() => cvSubmissions.id, { onDelete: "cascade" }),
    /** Reference of the merged CV at merge time (VSG-CV-...), for the history list. */
    mergedCode: text().notNull(),
    matchedOn: text({ enum: CV_MERGE_MATCH_FIELDS }).array().notNull(),
    movedRows: jsonb().$type<CvMergeMovedRows>().notNull().default(emptyJsonObject),
    fieldChanges: jsonb().$type<CvMergeFieldChanges>().notNull().default(emptyJsonObject),
    status: text({ enum: CV_MERGE_STATUSES }).notNull().default("merged"),
    undoUntil: tstz().notNull(),
    /** Staff note on why the two CVs are the same person (optional, staff-only). */
    notes: text(),
    mergedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    undoneByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    undoneAt: tstz(),
    finalisedAt: tstz(),
    ...timestamps,
  },
  (t) => [
    index("cv_merges_kept_idx").on(t.keptCvSubmissionId, t.createdAt),
    index("cv_merges_merged_idx").on(t.mergedCvSubmissionId),
    // A CV is merged into one other CV at a time (an undone merge does not count).
    uniqueIndex("cv_merges_live_merged_uq").on(t.mergedCvSubmissionId).where(sql`${t.status} <> 'undone'`),
    // Daily task: merges whose undo window is over.
    index("cv_merges_undo_idx").on(t.undoUntil).where(sql`${t.status} = 'merged'`),
    index("cv_merges_status_idx").on(t.status, t.createdAt),
    index("cv_merges_merged_by_idx").on(t.mergedByUserId),
    index("cv_merges_undone_by_idx").on(t.undoneByUserId),
    check("cv_merges_distinct_chk", sql`${t.keptCvSubmissionId} <> ${t.mergedCvSubmissionId}`),
    check("cv_merges_matched_on_chk", sql`cardinality(${t.matchedOn}) > 0`),
    check("cv_merges_moved_rows_chk", sql`jsonb_typeof(${t.movedRows}) = 'object'`),
    check("cv_merges_field_changes_chk", sql`jsonb_typeof(${t.fieldChanges}) = 'object'`),
    check("cv_merges_notes_chk", sql`${t.notes} is null or char_length(${t.notes}) <= 500`),
    check("cv_merges_undone_chk", sql`(${t.status} = 'undone') = (${t.undoneAt} is not null)`),
    check("cv_merges_final_chk", sql`(${t.status} = 'final') = (${t.finalisedAt} is not null)`),
  ],
);

/** Pairs staff marked "not the same person": the finder does not offer them again (one row per unordered pair). */
export const cvDuplicateDismissals = pgTable(
  "cv_duplicate_dismissals",
  {
    id: pk(),
    cvSubmissionId: uuid()
      .notNull()
      .references(() => cvSubmissions.id, { onDelete: "cascade" }),
    otherCvSubmissionId: uuid()
      .notNull()
      .references(() => cvSubmissions.id, { onDelete: "cascade" }),
    reason: text(),
    dismissedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...createdAtOnly,
  },
  (t) => [
    uniqueIndex("cv_duplicate_dismissals_pair_uq").on(sql`least(${t.cvSubmissionId}, ${t.otherCvSubmissionId})`, sql`greatest(${t.cvSubmissionId}, ${t.otherCvSubmissionId})`),
    index("cv_duplicate_dismissals_other_idx").on(t.otherCvSubmissionId),
    index("cv_duplicate_dismissals_by_idx").on(t.dismissedByUserId),
    check("cv_duplicate_dismissals_distinct_chk", sql`${t.cvSubmissionId} <> ${t.otherCvSubmissionId}`),
    check("cv_duplicate_dismissals_reason_chk", sql`${t.reason} is null or char_length(${t.reason}) <= 300`),
  ],
);

export type CvMergeRow = typeof cvMerges.$inferSelect;
export type CvDuplicateDismissalRow = typeof cvDuplicateDismissals.$inferSelect;
