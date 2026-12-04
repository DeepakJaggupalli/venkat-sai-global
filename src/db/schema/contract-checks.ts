/**
 * Contract check after arrival. Layer 31 — after worker_checkins (26).
 * Every safety check-in (and the People Portal home) asks "Is your job and pay the same as your contract?" until the
 * worker answers: one answer per placement (CV). "No" or "Not sure" alerts staff at once and stays open until staff
 * record what they found (Contract problems queue, /admin/checkins/contracts — separate from the urgent help queue).
 * Answers are staff-only (candidates.manage); the worker's comment never goes into notifications, audit metadata or
 * logs. Nothing is created before the first answer.
 */
import { sql } from "drizzle-orm";
import { check, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps, tstz } from "./_shared";
import { organizations, users } from "./core";
import { cvSubmissions } from "./cv-submissions";
import { workerCheckins } from "./worker-checkins";

export const CONTRACT_CHECK_ANSWERS = ["yes", "no", "not_sure"] as const;
export type ContractCheckAnswer = (typeof CONTRACT_CHECK_ANSWERS)[number];

/** ok = same as the contract; open = "no" or "not sure", waiting for staff; resolved = staff recorded the outcome. */
export const CONTRACT_CHECK_STATUSES = ["ok", "open", "resolved"] as const;
export type ContractCheckStatus = (typeof CONTRACT_CHECK_STATUSES)[number];

/** Where the answer came from: the private check-in link, the People Portal home, or staff after a call. */
export const CONTRACT_CHECK_SOURCES = ["checkin", "portal", "staff"] as const;
export type ContractCheckSource = (typeof CONTRACT_CHECK_SOURCES)[number];

/** What staff found when they closed an open check. */
export const CONTRACT_CHECK_OUTCOMES = ["fixed", "worker_accepted", "no_difference", "not_fixed"] as const;
export type ContractCheckOutcome = (typeof CONTRACT_CHECK_OUTCOMES)[number];

export const workerContractChecks = pgTable(
  "worker_contract_checks",
  {
    id: pk(),
    cvSubmissionId: uuid()
      .notNull()
      .references(() => cvSubmissions.id, { onDelete: "cascade" }),
    /** Employer or agency the worker was supplied to when they answered (copied from the CV; kept if the CV changes). */
    organizationId: uuid().references(() => organizations.id, { onDelete: "set null" }),
    answer: text({ enum: CONTRACT_CHECK_ANSWERS }).notNull(),
    /** The worker's own words (optional). Staff-only: never in notifications, audit metadata or logs. */
    comment: text(),
    source: text({ enum: CONTRACT_CHECK_SOURCES }).notNull(),
    /** The check-in the answer came with (source "checkin"). */
    checkinId: uuid().references(() => workerCheckins.id, { onDelete: "set null" }),
    /** People Portal account (source "portal") or staff member (source "staff"); null for a check-in link. */
    answeredByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** First answer, or the later "no" / "not sure" that replaced a "yes". */
    answeredAt: tstz().notNull().defaultNow(),
    status: text({ enum: CONTRACT_CHECK_STATUSES }).notNull(),
    outcome: text({ enum: CONTRACT_CHECK_OUTCOMES }),
    /** What staff did (staff-only). */
    staffNote: text(),
    resolvedAt: tstz(),
    resolvedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    // One answer per placement; also serves the CV foreign key. Writes: insert ... on conflict (cv_submission_id) do nothing.
    uniqueIndex("worker_contract_checks_cv_uq").on(t.cvSubmissionId),
    index("worker_contract_checks_status_idx").on(t.status, t.answeredAt),
    index("worker_contract_checks_org_idx").on(t.organizationId),
    index("worker_contract_checks_checkin_idx").on(t.checkinId),
    index("worker_contract_checks_answered_by_idx").on(t.answeredByUserId),
    index("worker_contract_checks_resolved_by_idx").on(t.resolvedByUserId),
    check("worker_contract_checks_comment_chk", sql`${t.comment} is null or char_length(${t.comment}) <= 1000`),
    check("worker_contract_checks_note_chk", sql`${t.staffNote} is null or char_length(${t.staffNote}) <= 1000`),
    check("worker_contract_checks_status_chk", sql`(${t.answer} = 'yes') = (${t.status} = 'ok')`),
    check("worker_contract_checks_resolved_chk", sql`(${t.status} = 'resolved') = (${t.resolvedAt} is not null and ${t.outcome} is not null)`),
  ],
);
