/**
 * Office calendar links. Layer 40 — after core (users) only; imports nothing from a later layer.
 * Every staff member sees one office calendar at /admin/calendar (interviews, test and training days, travel,
 * requirement dates, contract ends, passport expiries, help requests, follow-ups and events), built on each request
 * from the tables that own those dates; nothing is copied here. This table only holds each staff member's private
 * calendar link (/api/v1/calendar/<token>.ics) for Google Calendar, Outlook or an iPhone: which kinds of dates it
 * carries and the token version.
 * The link is a signed token (src/lib/signed-token.ts, purpose "office-calendar-feed", subject = this row's id) whose
 * version must equal `linkVersion`: "New link" and "Stop link" add one, so every older copy stops working. The token
 * itself ends 365 days after `linkIssuedAt`. Every read checks the switches, the account (active staff, two-factor
 * rule) and the person's permissions again, so someone who leaves or loses a permission stops getting those dates
 * without anyone touching this row.
 * Privacy: the feed carries reference codes and kinds of dates only (never names, phone numbers or notes); this row
 * holds no personal data beyond the account it belongs to. Users are anonymised, never deleted: account erasure
 * deletes this row (privacy/erasure.ts).
 */
import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps, tstz } from "./_shared";
import { users } from "./core";

export const staffCalendarFeeds = pgTable(
  "staff_calendar_feeds",
  {
    id: pk(),
    /** The staff member the link belongs to (one link per person). */
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Kinds of dates in the link (CALENDAR_FEED_TYPES in src/modules/office-calendar/rules.ts); only kinds the person may still open are sent. */
    types: text().array().notNull(),
    /** Signed-token version: "New link" and "Stop link" add one, so every older copy stops working. */
    linkVersion: integer().notNull().default(1),
    /** When the current link was made (whole seconds): the token stops working 365 days later. */
    linkIssuedAt: tstz().notNull(),
    /** Set when the person, or an admin with users.security, stopped the link (null = working). */
    stoppedAt: tstz(),
    stoppedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Last time a calendar app read the link (written at most once an hour). */
    lastReadAt: tstz(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("staff_calendar_feeds_user_uq").on(t.userId),
    index("staff_calendar_feeds_stopped_by_idx").on(t.stoppedByUserId),
    check("staff_calendar_feeds_types_chk", sql`cardinality(${t.types}) between 1 and 20`),
    check("staff_calendar_feeds_version_chk", sql`${t.linkVersion} >= 1`),
    check("staff_calendar_feeds_stopped_chk", sql`${t.stoppedByUserId} is null or ${t.stoppedAt} is not null`),
  ],
);
