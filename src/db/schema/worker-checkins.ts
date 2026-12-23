/**
 * Safety check-ins for workers after they fly abroad. Layer 26 — after cv_submissions.
 * A daily task makes a check-in 7 and 30 days after a CV reaches "departed". Staff send the private link on WhatsApp
 * (automatic once the WhatsApp Business API is connected); the worker answers three questions. Any "no" or a problem
 * shows on the Command Centre home until staff mark it handled.
 */
import { sql } from "drizzle-orm";
import { boolean, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps, tstz } from "./_shared";
import { users } from "./core";
import { cvSubmissions } from "./cv-submissions";

export const CHECKIN_STATUSES = ["due", "sent", "answered", "needs_help", "handled"] as const;
export type CheckinStatus = (typeof CHECKIN_STATUSES)[number];

/**
 * Care after flying (care.after_flying, migration 0030): the check-ins made after arrival and at month 1, 3 and 6 (days
 * in Settings, each kind with its own switch). Null kind = a classic check-in (checkins.first_day / second_day).
 */
export const CARE_CHECKIN_KINDS = ["arrival", "month_1", "month_3", "month_6"] as const;
export type CareCheckinKind = (typeof CARE_CHECKIN_KINDS)[number];

export const workerCheckins = pgTable(
  "worker_checkins",
  {
    id: pk(),
    cvSubmissionId: uuid()
      .notNull()
      .references(() => cvSubmissions.id),
    /** Days after departure (Settings, Recruitment: 7 and 30 by default). */
    dayMark: integer().notNull(),
    /** Random link code (Crockford, 12 characters). */
    code: text().notNull(),
    status: text({ enum: CHECKIN_STATUSES }).notNull().default("due"),
    sentAt: tstz(),
    answeredAt: tstz(),
    reachedSafely: boolean(),
    paidOnTime: boolean(),
    treatedWell: boolean(),
    message: text(),
    /** Care after flying: which care check-in this is (null = classic check-in). */
    kind: text({ enum: CARE_CHECKIN_KINDS }),
    /** Care after flying: "Is your accommodation OK?" (null = not asked or not answered). */
    accommodationOk: boolean(),
    /** When the worker's own People Portal account was told (in-app, email or phone push); null = not told. */
    notifiedAt: tstz(),
    handledAt: tstz(),
    handledByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    staffNote: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("worker_checkins_code_uq").on(t.code),
    uniqueIndex("worker_checkins_cv_day_uq").on(t.cvSubmissionId, t.dayMark),
    index("worker_checkins_status_idx").on(t.status),
    index("worker_checkins_handled_by_idx").on(t.handledByUserId),
    // Care after flying: one check-in of each kind per CV (classic rows have no kind).
    uniqueIndex("worker_checkins_cv_kind_uq").on(t.cvSubmissionId, t.kind).where(sql`${t.kind} is not null`),
  ],
);
