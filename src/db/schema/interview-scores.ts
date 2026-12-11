/**
 * Employer interviewer score sheets for interview days (ops.interview_scores). Layer 45 — after bookings (21:
 * booking_slots, slot_bookings) and core (users); imports nothing from a later layer.
 *
 * One sheet per interview day (booking_slots.kind = "interview"): the criteria the employer scores (picked by staff
 * from a small library plus up to three custom ones; a new sheet starts from the last sheet of the same requirement)
 * and the private link. One row per individual booking of that day ("Candidate N", numbers never reused on a sheet):
 * a 1 to 5 score per criterion, a decision with the same values as slot_bookings.outcome (shown to the employer as
 * Selected / Hold / Not selected), a short note and who scored. Staff apply a decision to the booking's result (and a
 * linked CV to Selected) with one click; nothing is applied automatically.
 *
 * The link is a signed token (src/lib/signed-token.ts, purpose "interview-scores", subject = sheet id) whose version
 * must equal `linkVersion`: "Share again" and "Stop link" add one, so every older copy stops working. Access also ends
 * at `expiresAt` (the interview date plus interview_scores.link_days_after, venue time), when the day is cancelled,
 * and while the switch ops.interview_scores is off. Employer portal members of the requirement's organisation reach
 * the same sheets without the link while it is shared.
 * Privacy: scores, decisions and notes are staff and employer only, never shown to workers. The employer sees the name
 * and trade from the booking, never phone, email, staff notes or the organisation. Group bookings and people under 18
 * are never on a sheet. interview_scores.daily deletes the score rows of days older than interview_scores.keep_months
 * (the applied result stays on slot_bookings.outcome).
 */
import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, smallint, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { emptyJsonObject, pk, timestamps, tstz } from "./_shared";
import { bookingSlots, SLOT_BOOKING_OUTCOMES, slotBookings } from "./bookings";
import { users } from "./core";

/** draft = never shared · shared = link issued (expired is derived from expiresAt) · stopped = staff stopped the link. */
export const INTERVIEW_SCORE_SHEET_STATUSES = ["draft", "shared", "stopped"] as const;
export type InterviewScoreSheetStatus = (typeof INTERVIEW_SCORE_SHEET_STATUSES)[number];

/** Who saved the scores: the employer through the link, an employer portal member, or staff typing a paper sheet. */
export const INTERVIEW_SCORE_SOURCES = ["employer_link", "employer_portal", "staff"] as const;
export type InterviewScoreSource = (typeof INTERVIEW_SCORE_SOURCES)[number];

/**
 * One criterion of a sheet: a library key (trade_skill, safety, experience, communication, attitude; label editable)
 * or custom_1 .. custom_3 with the label staff typed. Keys are unique on a sheet; checked by the service.
 */
export type InterviewScoreCriterion = { key: string; label: string };

export const interviewScoreSheets = pgTable(
  "interview_score_sheets",
  {
    id: pk(),
    /** The interview day (one sheet per day). */
    slotId: uuid()
      .notNull()
      .references(() => bookingSlots.id, { onDelete: "cascade" }),
    /** 1 to 8 criteria, in the order the employer sees them. Frozen once anyone on the sheet has scores. */
    criteria: jsonb().$type<InterviewScoreCriterion[]>().notNull(),
    status: text({ enum: INTERVIEW_SCORE_SHEET_STATUSES }).notNull().default("draft"),
    /** Signed-token version; 0 = never shared. */
    linkVersion: integer().notNull().default(0),
    /** When the current link was issued (whole seconds): the token itself stops working 30 days later. */
    linkIssuedAt: tstz(),
    /** The link works until then (end of the interview date + interview_scores.link_days_after, venue time). */
    expiresAt: tstz(),
    sharedAt: tstz(),
    sharedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    stoppedAt: tstz(),
    stoppedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Highest candidate number given on this sheet; numbers are taken under the sheet's row lock and never reused. */
    lastNumber: smallint().notNull().default(0),
    lastOpenedAt: tstz(),
    lastScoredAt: tstz(),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("interview_score_sheets_slot_uq").on(t.slotId),
    index("interview_score_sheets_shared_by_idx").on(t.sharedByUserId),
    index("interview_score_sheets_stopped_by_idx").on(t.stoppedByUserId),
    index("interview_score_sheets_created_by_idx").on(t.createdByUserId),
    check("interview_score_sheets_criteria_chk", sql`jsonb_typeof(${t.criteria}) = 'array' and jsonb_array_length(${t.criteria}) between 1 and 8`),
    check("interview_score_sheets_link_version_chk", sql`${t.linkVersion} >= 0`),
    check("interview_score_sheets_last_number_chk", sql`${t.lastNumber} between 0 and 999`),
    check(
      "interview_score_sheets_shared_chk",
      sql`${t.status} = 'draft' or (${t.linkVersion} > 0 and ${t.sharedAt} is not null and ${t.linkIssuedAt} is not null and ${t.expiresAt} is not null)`,
    ),
    check("interview_score_sheets_stopped_chk", sql`${t.status} <> 'stopped' or ${t.stoppedAt} is not null`),
  ],
);

/**
 * One person on a sheet: an individual, not cancelled booking of the day (made when the sheet is shared, and for
 * later walk-ins when the sheet is opened). The row stays when the booking is cancelled (hidden from the employer).
 * `appliedDecision` is what staff last applied to the booking's result; a later employer change shows as "changed".
 */
export const interviewScores = pgTable(
  "interview_scores",
  {
    id: pk(),
    sheetId: uuid()
      .notNull()
      .references(() => interviewScoreSheets.id, { onDelete: "cascade" }),
    slotBookingId: uuid()
      .notNull()
      .references(() => slotBookings.id, { onDelete: "cascade" }),
    /** "Candidate 3" on this sheet. */
    number: smallint().notNull(),
    /** Criterion key -> whole score 1 to 5; only keys of the sheet's criteria (checked by the service). */
    scores: jsonb().$type<Record<string, number>>().notNull().default(emptyJsonObject),
    /** selected = Selected · waitlisted = Hold · not_selected = Not selected (same values as slot_bookings.outcome). */
    decision: text({ enum: SLOT_BOOKING_OUTCOMES }),
    /** The interviewer's short note. Staff and employer only: never shown to the worker. */
    note: text(),
    /** Who scored, as typed on the link (or the portal member's / staff member's name). */
    interviewerName: text(),
    source: text({ enum: INTERVIEW_SCORE_SOURCES }),
    scoredAt: tstz(),
    /** Portal member or staff member who saved (null for the link). */
    scoredByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    appliedDecision: text({ enum: SLOT_BOOKING_OUTCOMES }),
    appliedAt: tstz(),
    appliedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    // A booking belongs to one day, so to one sheet.
    uniqueIndex("interview_scores_booking_uq").on(t.slotBookingId),
    uniqueIndex("interview_scores_number_uq").on(t.sheetId, t.number),
    index("interview_scores_scored_by_idx").on(t.scoredByUserId),
    index("interview_scores_applied_by_idx").on(t.appliedByUserId),
    check("interview_scores_number_chk", sql`${t.number} between 1 and 999`),
    // Every value a whole number from 1 to 5 (jsonb_path_exists without vars is immutable).
    check(
      "interview_scores_scores_chk",
      sql`jsonb_typeof(${t.scores}) = 'object' and not jsonb_path_exists(${t.scores}, '$.* ? (@.type() != "number" || @ < 1 || @ > 5 || @ != @.floor())')`,
    ),
    check("interview_scores_note_chk", sql`${t.note} is null or char_length(${t.note}) <= 500`),
    check("interview_scores_interviewer_chk", sql`${t.interviewerName} is null or (btrim(${t.interviewerName}) <> '' and char_length(${t.interviewerName}) <= 120)`),
    check("interview_scores_scored_chk", sql`(${t.scoredAt} is null) = (${t.source} is null) and (${t.decision} is null or ${t.scoredAt} is not null)`),
    check("interview_scores_applied_chk", sql`(${t.appliedDecision} is null) = (${t.appliedAt} is null)`),
  ],
);
