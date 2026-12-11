/**
 * Monthly salary check for workers abroad. Layer 39 — after cv_submissions (17) and core (users, organizations); reads
 * worker_checkins (26), worker_returns (37) and help_requests (30) without foreign keys.
 * On the day of the month set in Settings (salary_checks.day_of_month, default 15) the daily salary_checks.daily task
 * asks every worker abroad about the month before: "Did you receive your full salary for <month> on time?" A worker
 * abroad is a Departed CV that has had a safety check-in (so it has a private link) and is the latest Departed CV of its
 * phone number. One row per placement (CV) and salary month, created "waiting"; an older waiting month of the same CV
 * closes as no_answer, so at most one month waits per worker. Staff send the private link (/checkin/<code>/salary) on
 * WhatsApp; a worker with a People Portal account (verified phone) also answers on the portal home. Late, Not paid and
 * Paid less open an item and alert staff at once (Salary checks, /admin/checkins/salary — separate from the urgent help
 * queue); staff close it with an outcome and a note. Asking stops when the worker is back (worker_returns available or
 * closed, or a recorded contract end before the month) or after salary_checks.max_months months.
 * No salary amounts are collected: only the status. The worker's comment and the staff note are staff-only: never in
 * notifications, audit metadata or logs. Waiting rows close as no_answer after 35 days; rows are deleted 24 months after
 * their salary month (open items stay until resolved). Everything cascades with the CV.
 */
import { sql } from "drizzle-orm";
import { check, date, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps, tstz } from "./_shared";
import { organizations, users } from "./core";
import { cvSubmissions } from "./cv-submissions";

/** The worker's answer. Late and less at the same time is "paid_less" (the form says so). */
export const SALARY_CHECK_ANSWERS = ["on_time", "late", "not_paid", "paid_less"] as const;
export type SalaryCheckAnswer = (typeof SALARY_CHECK_ANSWERS)[number];

/**
 * Answers that are a salary problem (they open an item for staff). Also the employer scorecard's "worker with a
 * problem" rule, unless staff closed the item with the outcome "no_problem".
 */
export const SALARY_CHECK_PROBLEM_ANSWERS = ["late", "not_paid", "paid_less"] as const satisfies readonly SalaryCheckAnswer[];
export type SalaryCheckProblemAnswer = (typeof SALARY_CHECK_PROBLEM_ANSWERS)[number];

/**
 * waiting = asked, no answer yet · ok = full salary on time · open = late, not paid or paid less, waiting for staff ·
 * resolved = staff recorded the outcome · no_answer = the month closed without an answer (35 days, or the next month).
 */
export const SALARY_CHECK_STATUSES = ["waiting", "ok", "open", "resolved", "no_answer"] as const;
export type SalaryCheckStatus = (typeof SALARY_CHECK_STATUSES)[number];

/** Where the answer came from: the private check-in link, the People Portal home, or staff after a call. */
export const SALARY_CHECK_SOURCES = ["checkin", "portal", "staff"] as const;
export type SalaryCheckSource = (typeof SALARY_CHECK_SOURCES)[number];

/** What staff found when they closed an open item ("worker_declined" = the worker asked us not to act). */
export const SALARY_CHECK_OUTCOMES = ["paid", "partly_paid", "still_unpaid", "no_problem", "worker_declined"] as const;
export type SalaryCheckOutcome = (typeof SALARY_CHECK_OUTCOMES)[number];

export const workerSalaryChecks = pgTable(
  "worker_salary_checks",
  {
    id: pk(),
    cvSubmissionId: uuid()
      .notNull()
      .references(() => cvSubmissions.id, { onDelete: "cascade" }),
    /** Employer or agency the worker was supplied to when asked (copied from the CV; kept if the CV changes later). */
    organizationId: uuid().references(() => organizations.id, { onDelete: "set null" }),
    /** First day of the salary month asked about (YYYY-MM-01). */
    salaryMonth: date({ mode: "string" }).notNull(),
    status: text({ enum: SALARY_CHECK_STATUSES }).notNull().default("waiting"),
    /** Last time staff opened WhatsApp with the private link (null = still to send). */
    sentAt: tstz(),
    answer: text({ enum: SALARY_CHECK_ANSWERS }),
    /** The worker's own words (optional; amounts are never asked for). Staff-only: never in notifications, audit metadata or logs. */
    comment: text(),
    source: text({ enum: SALARY_CHECK_SOURCES }),
    /** Language of the page the worker answered on (en / hi / te): the next WhatsApp link opens in it. */
    locale: text(),
    /** People Portal account (source "portal") or staff member (source "staff"); null for a check-in link. */
    answeredByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    answeredAt: tstz(),
    outcome: text({ enum: SALARY_CHECK_OUTCOMES }),
    /** What staff did (staff only). */
    staffNote: text(),
    resolvedAt: tstz(),
    resolvedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    // One row per placement and month; also serves the CV foreign key. Inserts: onConflictDoNothing({ target: [t.cvSubmissionId, t.salaryMonth] }).
    uniqueIndex("worker_salary_checks_cv_month_uq").on(t.cvSubmissionId, t.salaryMonth),
    // Queue tabs (open, to send, sent), the no-answer sweep and retention.
    index("worker_salary_checks_status_idx").on(t.status, t.salaryMonth),
    // Per-employer counts; also serves the organisation foreign key.
    index("worker_salary_checks_org_idx").on(t.organizationId, t.salaryMonth),
    index("worker_salary_checks_answered_by_idx").on(t.answeredByUserId),
    index("worker_salary_checks_resolved_by_idx").on(t.resolvedByUserId),
    check("worker_salary_checks_month_chk", sql`extract(day from ${t.salaryMonth}) = 1`),
    check(
      "worker_salary_checks_answer_chk",
      sql`(${t.answer} is null) = (${t.status} in ('waiting', 'no_answer')) and (${t.answer} is null) = (${t.answeredAt} is null) and (${t.answer} is null) = (${t.source} is null) and (${t.answer} is null or (${t.answer} = 'on_time') = (${t.status} = 'ok')) and (${t.comment} is null or ${t.answer} is not null)`,
    ),
    check("worker_salary_checks_resolved_chk", sql`(${t.status} = 'resolved') = (${t.resolvedAt} is not null and ${t.outcome} is not null)`),
    check(
      "worker_salary_checks_text_chk",
      sql`(${t.comment} is null or char_length(${t.comment}) <= 500) and (${t.staffNote} is null or char_length(${t.staffNote}) <= 1000) and (${t.locale} is null or char_length(${t.locale}) <= 12)`,
    ),
  ],
);
