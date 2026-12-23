/**
 * Online interviews with employers (ops.online_interviews). Layer 69 — after bookings (21: booking_slots,
 * slot_bookings) and core (users); imports nothing from a later layer.
 *
 * Extends an interview day (booking_slots.kind = "interview"): when the employer interviews by video, staff paste the
 * meeting link the employer sent (Zoom, Google Meet, Teams...; never made by the system), the employer's time zone and
 * where workers join (at our office, or on their own phone), and give each booked person a time. Times are stored as
 * "HH:MM" at the venue (the office, India time, like booking_slots.startTime) and shown in both time zones with the
 * time-zone helpers of the recruitment module. Attendance stays on slot_bookings.status (attended / no_show), and the
 * scores stay on the interview score sheet of the day (interview_scores): this table adds only the call details and a
 * short join result per person (joined, no answer, connection problem).
 * Reminders: the staff in-app reminder before the day starts and the employer email (to `employerEmail`, the meeting
 * link and the times in the employer's zone) are sent once each (`staffRemindedAt`, `employerRemindedAt`); workers are
 * reminded by staff on WhatsApp (`workerRemindedAt` marks the button press).
 * Privacy: the meeting link is shown to staff, to the employer and, when workers join on their own phone, to the
 * booked worker on their entry pass only. Workers never see the employer's email or other people's times.
 */
import { sql } from "drizzle-orm";
import { check, index, pgTable, smallint, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps, tstz } from "./_shared";
import { bookingSlots, slotBookings } from "./bookings";
import { users } from "./core";

/** office = workers come to our office and join from there · own_phone = workers join from their own phone. */
export const ONLINE_INTERVIEW_WORKER_JOINS = ["office", "own_phone"] as const;
export type OnlineInterviewWorkerJoins = (typeof ONLINE_INTERVIEW_WORKER_JOINS)[number];

/** Recorded by staff during the call. */
export const ONLINE_INTERVIEW_JOIN_RESULTS = ["joined", "no_answer", "connection_problem"] as const;
export type OnlineInterviewJoinResult = (typeof ONLINE_INTERVIEW_JOIN_RESULTS)[number];

export const ONLINE_INTERVIEW_URL_MAX = 500;
export const ONLINE_INTERVIEW_NOTE_MAX = 300;

export const onlineInterviews = pgTable(
  "online_interviews",
  {
    id: pk(),
    /** The interview day (one row per day). */
    slotId: uuid()
      .notNull()
      .references(() => bookingSlots.id, { onDelete: "cascade" }),
    /** Pasted by staff (https only). */
    meetingUrl: text().notNull(),
    /** Meeting ID, passcode or dial-in as the employer sent it (staff and employer; workers only when joining on their phone). */
    meetingNote: text(),
    /** IANA zone of the employer ("Asia/Dubai"). */
    employerTimeZone: text().notNull(),
    employerContactName: text(),
    /** Lower-cased. The reminder email goes here (optional). */
    employerEmail: text(),
    workerJoins: text({ enum: ONLINE_INTERVIEW_WORKER_JOINS }).notNull().default("office"),
    /** Minutes per person used to suggest times (online_interviews.default_minutes when null). */
    minutesPerPerson: smallint(),
    staffRemindedAt: tstz(),
    employerRemindedAt: tstz(),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("online_interviews_slot_uq").on(t.slotId),
    index("online_interviews_created_by_idx").on(t.createdByUserId),
    index("online_interviews_updated_by_idx").on(t.updatedByUserId),
    check("online_interviews_url_chk", sql`${t.meetingUrl} ~ '^https://' and char_length(${t.meetingUrl}) <= 500`),
    check("online_interviews_note_chk", sql`${t.meetingNote} is null or char_length(${t.meetingNote}) <= 300`),
    check("online_interviews_zone_chk", sql`char_length(${t.employerTimeZone}) between 1 and 64`),
    check("online_interviews_contact_chk", sql`${t.employerContactName} is null or char_length(${t.employerContactName}) <= 120`),
    check("online_interviews_email_chk", sql`${t.employerEmail} is null or (${t.employerEmail} = lower(${t.employerEmail}) and char_length(${t.employerEmail}) <= 254)`),
    check("online_interviews_minutes_chk", sql`${t.minutesPerPerson} is null or ${t.minutesPerPerson} between 5 and 120`),
  ],
);

/** One booked person's time on an online interview day, and how the call went. */
export const onlineInterviewTimes = pgTable(
  "online_interview_times",
  {
    id: pk(),
    onlineInterviewId: uuid()
      .notNull()
      .references(() => onlineInterviews.id, { onDelete: "cascade" }),
    slotBookingId: uuid()
      .notNull()
      .references(() => slotBookings.id, { onDelete: "cascade" }),
    /** "HH:MM" at the venue (India time), 24-hour clock. */
    startTime: text().notNull(),
    joinResult: text({ enum: ONLINE_INTERVIEW_JOIN_RESULTS }),
    joinNote: text(),
    /** Staff pressed "Reminded on WhatsApp" for this person. */
    workerRemindedAt: tstz(),
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    // A booking belongs to one day, so to one online interview.
    uniqueIndex("online_interview_times_booking_uq").on(t.slotBookingId),
    index("online_interview_times_interview_idx").on(t.onlineInterviewId, t.startTime),
    index("online_interview_times_updated_by_idx").on(t.updatedByUserId),
    check("online_interview_times_start_chk", sql`${t.startTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
    check("online_interview_times_note_chk", sql`${t.joinNote} is null or char_length(${t.joinNote}) <= 200`),
  ],
);
