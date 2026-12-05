/**
 * Returning workers. Layer 37 — after cv_submissions (17) and core (users).
 * A worker we placed abroad (a CV that reached Departed) tells us in the People Portal (/talent/next-job; the account is
 * linked by its VERIFIED phone only) that they are back and want a new job, or when their contract ends; staff record the
 * same from the CV page after a call. One row per placement (CV), worked at /admin/returning-workers with the worker's
 * history from our own records (the placement, employer feedback, safety check-ins, Venkat Sai assessments; read without
 * foreign keys). Available workers come first in CV matching.
 * A new job is always a NEW CV journey (the worker applies again, or staff add a walk-in through Send your CV), so
 * check-ins, employer feedback, family contacts and per-worker invoices stay per placement; `newCvSubmissionId` links it
 * when staff close the row as redeployed.
 * `contractEndsOn` is only ever what the worker or staff recorded, never estimated. The worker's note and the staff note
 * are staff-only: never in notifications, audit metadata or logs. The daily returning_workers.daily task sends the
 * contract-end reminder once per date, closes rows nobody touched for a year (outcome "expired") and deletes closed rows
 * a year after closing. Everything cascades with the CV.
 */
import { sql } from "drizzle-orm";
import { check, date, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { emptyTextArray, pk, timestamps, tstz } from "./_shared";
import { users } from "./core";
import { cvSubmissions } from "./cv-submissions";

/** abroad = still working abroad, contract end recorded · available = back (or soon) and wants a new job · closed = done. */
export const WORKER_RETURN_STATUSES = ["abroad", "available", "closed"] as const;
export type WorkerReturnStatus = (typeof WORKER_RETURN_STATUSES)[number];

/** Who last reported the situation: the worker in the People Portal, or staff after a call or visit. */
export const WORKER_RETURN_SOURCES = ["talent_portal", "staff"] as const;
export type WorkerReturnSource = (typeof WORKER_RETURN_SOURCES)[number];

/** Outcomes staff can choose when they close a row (the worker's "I do not need a job now" is not_looking). */
export const WORKER_RETURN_STAFF_OUTCOMES = ["redeployed", "not_looking", "found_elsewhere", "unreachable", "other"] as const;
export type WorkerReturnStaffOutcome = (typeof WORKER_RETURN_STAFF_OUTCOMES)[number];
/** Every outcome: the staff ones plus "expired" (closed by the daily task after a year without news). */
export const WORKER_RETURN_OUTCOMES = [...WORKER_RETURN_STAFF_OUTCOMES, "expired"] as const;
export type WorkerReturnOutcome = (typeof WORKER_RETURN_OUTCOMES)[number];

export const workerReturns = pgTable(
  "worker_returns",
  {
    id: pk(),
    /** The placement the worker is coming back from: a CV that reached Departed. One row per CV. */
    cvSubmissionId: uuid()
      .notNull()
      .references(() => cvSubmissions.id, { onDelete: "cascade" }),
    status: text({ enum: WORKER_RETURN_STATUSES }).notNull(),
    /** Who last reported the situation (the worker or staff). */
    source: text({ enum: WORKER_RETURN_SOURCES }).notNull(),
    /** End of the contract abroad as the worker or staff gave it (never estimated). Required while abroad; drives the reminder. */
    contractEndsOn: date({ mode: "string" }),
    /** Day the worker came back to India (optional). */
    returnedOn: date({ mode: "string" }),
    /** First day the worker can start a new job. Required while available. */
    availableFrom: date({ mode: "string" }),
    /** When the row last became available: list order, and one staff alert per report. */
    availableSince: tstz(),
    /** ISO country codes the worker wants to work in (up to 5; the service keeps only countries in the taxonomy). */
    countryCodes: text().array().notNull().default(emptyTextArray),
    /** Trades the worker wants (up to 3; the first is prefilled from the CV). */
    trades: text().array().notNull().default(emptyTextArray),
    /** The worker's own words (optional). Staff only. */
    workerNote: text(),
    /** Staff only. */
    staffNote: text(),
    /** People Portal account or staff member who last changed the row. */
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** The contract-end reminder went out for the current contractEndsOn (cleared when the date changes). */
    remindedAt: tstz(),
    outcome: text({ enum: WORKER_RETURN_OUTCOMES }),
    /** The new CV journey (same mobile number) when the outcome is redeployed. */
    newCvSubmissionId: uuid().references(() => cvSubmissions.id, { onDelete: "set null" }),
    closedAt: tstz(),
    /** Staff member or the worker's own account that closed it; null = the daily task. */
    closedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("worker_returns_cv_uq").on(t.cvSubmissionId),
    index("worker_returns_status_idx").on(t.status, t.availableFrom),
    index("worker_returns_contract_end_idx").on(t.contractEndsOn).where(sql`${t.status} = 'abroad'`),
    index("worker_returns_closed_idx").on(t.closedAt).where(sql`${t.status} = 'closed'`),
    index("worker_returns_new_cv_idx").on(t.newCvSubmissionId),
    index("worker_returns_updated_by_idx").on(t.updatedByUserId),
    index("worker_returns_closed_by_idx").on(t.closedByUserId),
    check("worker_returns_available_chk", sql`${t.status} <> 'available' or (${t.availableFrom} is not null and ${t.availableSince} is not null)`),
    check("worker_returns_abroad_chk", sql`${t.status} <> 'abroad' or ${t.contractEndsOn} is not null`),
    check("worker_returns_closed_chk", sql`(${t.status} = 'closed') = (${t.closedAt} is not null and ${t.outcome} is not null)`),
    check("worker_returns_new_cv_chk", sql`${t.newCvSubmissionId} is null or (${t.outcome} = 'redeployed' and ${t.newCvSubmissionId} <> ${t.cvSubmissionId})`),
    check("worker_returns_lists_chk", sql`cardinality(${t.countryCodes}) <= 5 and cardinality(${t.trades}) <= 3`),
    check(
      "worker_returns_notes_chk",
      sql`(${t.workerNote} is null or char_length(${t.workerNote}) <= 500) and (${t.staffNote} is null or char_length(${t.staffNote}) <= 1000)`,
    ),
  ],
);
