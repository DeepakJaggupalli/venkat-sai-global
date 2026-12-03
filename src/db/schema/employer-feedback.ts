/**
 * Employer feedback on placed workers. Layer 27 — after cv_submissions.
 * A daily task makes one request per placement a set number of days after the CV reaches "departed" (Settings,
 * Recruitment: 90 by default). Staff send the private link to the employer; the employer rates work quality and
 * conduct (1 to 5), says whether they would hire the worker again and can add a comment. The answers form a
 * verified work history on the CV.
 */
import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, smallint, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps, tstz } from "./_shared";
import { cvSubmissions } from "./cv-submissions";

export const EMPLOYER_FEEDBACK_STATUSES = ["due", "sent", "answered"] as const;
export type EmployerFeedbackStatus = (typeof EMPLOYER_FEEDBACK_STATUSES)[number];

export const employerFeedback = pgTable(
  "employer_feedback",
  {
    id: pk(),
    cvSubmissionId: uuid()
      .notNull()
      .references(() => cvSubmissions.id),
    /** Random link code (Crockford, 12 characters). */
    code: text().notNull(),
    status: text({ enum: EMPLOYER_FEEDBACK_STATUSES }).notNull().default("due"),
    sentAt: tstz(),
    answeredAt: tstz(),
    /** 1 (poor) to 5 (excellent). */
    workQuality: smallint(),
    conduct: smallint(),
    wouldRehire: boolean(),
    comments: text(),
    respondentName: text(),
    respondentRole: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("employer_feedback_code_uq").on(t.code),
    uniqueIndex("employer_feedback_cv_uq").on(t.cvSubmissionId),
    index("employer_feedback_status_idx").on(t.status),
    check("employer_feedback_work_quality_chk", sql`${t.workQuality} is null or ${t.workQuality} between 1 and 5`),
    check("employer_feedback_conduct_chk", sql`${t.conduct} is null or ${t.conduct} between 1 and 5`),
    check("employer_feedback_comments_chk", sql`${t.comments} is null or char_length(${t.comments}) <= 1500`),
    check("employer_feedback_names_chk", sql`(${t.respondentName} is null or char_length(${t.respondentName}) <= 120) and (${t.respondentRole} is null or char_length(${t.respondentRole}) <= 120)`),
  ],
);
