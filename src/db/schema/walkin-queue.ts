/**
 * Walk-in token queue for interview and trade test days. Layer 41 — after core (users) and bookings (21, slots and
 * bookings); imports nothing from a later layer.
 *
 * On a test or interview day the front desk opens one queue per date and venue (/admin/queue) and gives each person a
 * token number: from their booking, as a walk-in typed at the desk (which also makes a staff booking through the
 * bookings module), or by the person scanning the QR poster at the door (/queue/<door link>). A full-screen display
 * (/queue-display/<display link>) on the waiting-room TV shows token numbers and counters only: never names, initials
 * or phone numbers.
 *
 * Links are signed tokens (src/lib/signed-token.ts, purposes "walkin-queue-display" / "walkin-queue-door", subject =
 * this day's id) whose version must equal `displayLinkVersion` / `doorLinkVersion`: "New link" and "Stop link" add
 * one, so every older copy stops working; every link also ends with the queue's date (venue time).
 * Personal data: a first name and, for door walk-ins without a booking, the mobile number (consent recorded), kept for
 * the day's work only; the daily task clears them after `walkin_queue.keep_days` and keeps numbers and statuses for the
 * end-of-day counts. `ipHash` only, never the raw IP.
 */
import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, pgTable, smallint, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps, tstz } from "./_shared";
import { bookingSlots, slotBookings } from "./bookings";
import { branches } from "./branches";
import { users } from "./core";

/** open = issuing and calling tokens · closed = the day is over (final; tokens still waiting became not_seen). */
export const QUEUE_DAY_STATUSES = ["open", "closed"] as const;
export type QueueDayStatus = (typeof QUEUE_DAY_STATUSES)[number];

/**
 * waiting = in the queue · called = sent to a counter (Now serving on the display) · served = done · no_show = called
 * but did not come · skipped = passed over for now (documents missing, stepped out) · not_seen = still waiting when
 * the day closed · cancelled = issued by mistake or a duplicate.
 */
export const QUEUE_TOKEN_STATUSES = ["waiting", "called", "served", "no_show", "skipped", "not_seen", "cancelled"] as const;
export type QueueTokenStatus = (typeof QUEUE_TOKEN_STATUSES)[number];

/** booking = from a booking at the desk · desk = walk-in typed at the desk (a staff booking is made too) · door = the person scanned the door QR. */
export const QUEUE_TOKEN_SOURCES = ["booking", "desk", "door"] as const;
export type QueueTokenSource = (typeof QUEUE_TOKEN_SOURCES)[number];

export const walkinQueueDays = pgTable(
  "walkin_queue_days",
  {
    id: pk(),
    /** Calendar date at the venue (Asia/Kolkata). */
    date: date({ mode: "string" }).notNull(),
    /** Where the queue runs ("Main office", "Workshop yard"); one queue per date and venue. Same limit as booking_slots.venue. */
    venue: text().notNull(),
    /** Optional heading on the display ("Interview and 6G test day"); staff are told never to put an employer name here. */
    title: text(),
    /**
     * Counters and rooms people are sent to ("Desk 1", "Room A", "Test bay 2"), in display order: 1 to 12 entries. No
     * database default (SCHEMA_NOTES §2 rule 1): the service always writes the list; entry rules (trimmed, 1 to 30
     * characters, no duplicates ignoring case) are enforced by zod and the service.
     */
    counters: text().array().notNull(),
    status: text({ enum: QUEUE_DAY_STATUSES }).notNull().default("open"),
    /** Highest token number given; numbers are taken atomically (last_number + 1 ... returning) under the day's row lock. */
    lastNumber: integer().notNull().default(0),
    /** People can take a token by scanning the door QR (also needs the switch ops.walkin_queue_self_service). */
    doorOpen: boolean().notNull().default(false),
    /** Signed-link versions: "New link" and "Stop link" add one, so every older copy stops working. */
    displayLinkVersion: integer().notNull().default(1),
    doorLinkVersion: integer().notNull().default(1),
    closedAt: tstz(),
    closedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Office location of the queue (ops.branch_records; src/db/schema/branches.ts). Null = not set. */
    branchId: uuid().references(() => branches.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    // One queue per date and venue (venue compared trimmed and ignoring case). Expression index: every column as SQL
    // (SCHEMA_NOTES §2 rule 3); a 23505 on this name becomes "A queue for this date and place already exists".
    uniqueIndex("walkin_queue_days_date_venue_uq").on(sql`${t.date}`, sql`lower(btrim(${t.venue}))`),
    // The daily task closes open days whose date has passed.
    index("walkin_queue_days_open_idx").on(t.date).where(sql`status = 'open'`),
    index("walkin_queue_days_closed_by_idx").on(t.closedByUserId),
    index("walkin_queue_days_created_by_idx").on(t.createdByUserId),
    index("walkin_queue_days_branch_idx").on(t.branchId, t.date),
    check("walkin_queue_days_venue_chk", sql`btrim(${t.venue}) <> '' and char_length(${t.venue}) <= 300`),
    check("walkin_queue_days_title_chk", sql`${t.title} is null or (btrim(${t.title}) <> '' and char_length(${t.title}) <= 80)`),
    check("walkin_queue_days_counters_chk", sql`cardinality(${t.counters}) between 1 and 12`),
    check("walkin_queue_days_last_number_chk", sql`${t.lastNumber} between 0 and 999`),
    check("walkin_queue_days_versions_chk", sql`${t.displayLinkVersion} >= 1 and ${t.doorLinkVersion} >= 1`),
    check("walkin_queue_days_closed_chk", sql`${t.status} <> 'closed' or ${t.closedAt} is not null`),
  ],
);

export const walkinQueueTokens = pgTable(
  "walkin_queue_tokens",
  {
    id: pk(),
    dayId: uuid()
      .notNull()
      .references(() => walkinQueueDays.id, { onDelete: "cascade" }),
    /** Token number for the day (1, 2, 3 ...): with the counter, the only thing the display shows. */
    number: integer().notNull(),
    source: text({ enum: QUEUE_TOKEN_SOURCES }).notNull(),
    /** The booking behind the token (booking and desk tokens; door tokens matched to a booking or turned into one). */
    slotBookingId: uuid().references(() => slotBookings.id, { onDelete: "set null" }),
    /** What the person came for (a test or interview slot of that date); null = not known yet (door walk-in). */
    slotId: uuid().references(() => bookingSlots.id, { onDelete: "set null" }),
    /** First name only, for the desk list and the person's own ticket page; never on the display. Cleared after keep_days. */
    firstName: text(),
    /** E.164 mobile of a door walk-in without a booking (so the desk can make the booking); null once linked or cleared. */
    phone: text(),
    /** Door tokens: consent to be contacted about today's visit (required), and the privacy notice version shown. */
    consentToContact: boolean().notNull().default(false),
    privacyNoticeVersion: text(),
    status: text({ enum: QUEUE_TOKEN_STATUSES }).notNull().default("waiting"),
    /** Queue order: issue time, set again when a skipped or no-show person is put back (they go to the end). */
    queuedAt: tstz().notNull().defaultNow(),
    /** Counter or room the person was sent to (one of the day's counters, checked by the service). */
    counter: text(),
    /** Times the number was called (the display chimes again on each call). */
    callCount: smallint().notNull().default(0),
    calledAt: tstz(),
    /** When the token became served, no_show, skipped, not_seen or cancelled (null while waiting or called). */
    finishedAt: tstz(),
    statusChangedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    issuedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Door tokens: hashed network, for rate limits only. Cleared with the personal data. */
    ipHash: text(),
    /** When the first name, phone and ipHash were cleared (walkin_queue.keep_days). */
    personalDataClearedAt: tstz(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("walkin_queue_tokens_number_uq").on(t.dayId, t.number),
    // One live token per booking and per door phone number on a day.
    uniqueIndex("walkin_queue_tokens_booking_uq").on(t.dayId, t.slotBookingId).where(sql`slot_booking_id is not null and status <> 'cancelled'`),
    uniqueIndex("walkin_queue_tokens_phone_uq").on(t.dayId, t.phone).where(sql`phone is not null and status <> 'cancelled'`),
    // Call next: the day's waiting tokens in queue order.
    index("walkin_queue_tokens_waiting_idx").on(t.dayId, t.queuedAt, t.number).where(sql`status = 'waiting'`),
    index("walkin_queue_tokens_day_status_idx").on(t.dayId, t.status),
    index("walkin_queue_tokens_booking_idx").on(t.slotBookingId),
    index("walkin_queue_tokens_slot_idx").on(t.slotId),
    index("walkin_queue_tokens_status_changed_by_idx").on(t.statusChangedByUserId),
    index("walkin_queue_tokens_issued_by_idx").on(t.issuedByUserId),
    check("walkin_queue_tokens_number_chk", sql`${t.number} between 1 and 999`),
    check("walkin_queue_tokens_first_name_chk", sql`${t.firstName} is null or (btrim(${t.firstName}) <> '' and char_length(${t.firstName}) <= 40)`),
    check("walkin_queue_tokens_phone_chk", sql`${t.phone} is null or ${t.phone} ~ '^[+][1-9][0-9]{6,14}$'`),
    check("walkin_queue_tokens_door_consent_chk", sql`${t.source} <> 'door' or ${t.consentToContact} = true`),
    check("walkin_queue_tokens_counter_chk", sql`${t.counter} is null or (btrim(${t.counter}) <> '' and char_length(${t.counter}) <= 30)`),
    check("walkin_queue_tokens_called_chk", sql`${t.status} <> 'called' or (${t.counter} is not null and ${t.calledAt} is not null)`),
    check("walkin_queue_tokens_call_count_chk", sql`${t.callCount} between 0 and 50`),
    check("walkin_queue_tokens_finished_chk", sql`${t.status} in ('waiting', 'called') or ${t.finishedAt} is not null`),
  ],
);
