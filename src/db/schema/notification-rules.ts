/**
 * Notification controls (notifications.event_rules, notifications.quiet_hours, notifications.staff_push). Layer 55 —
 * references users (core) only; imports nothing from a later layer.
 *
 * notification_event_rules: the office's own rule per event (src/modules/notifications/events.ts): each channel on,
 * off or the code default (null), which staff roles receive a staff event (empty = everyone with its permission), and
 * whether it waits for the end of quiet hours (SMS, WhatsApp and phone push of non-mandatory events only). No row = the
 * code defaults. Mandatory events (security, legal, urgent help) can never be switched off.
 *
 * staff_push_choices: the events each staff member wants as phone push alerts (Web Push to their own phones, rows of
 * push_subscriptions with topic "staff_alerts" and their user id). Deleted with the user. Never seeded.
 */
import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, uuid } from "drizzle-orm/pg-core";

import { emptyTextArray, timestamps } from "./_shared";
import { users } from "./core";

/** Events staff can pick as phone push alerts (the public-facing arrivals the office must answer quickly). */
export const STAFF_PUSH_EVENTS = ["cv.received", "callback.requested", "help.requested", "requirement.received", "document_request.uploaded"] as const;
export type StaffPushEvent = (typeof STAFF_PUSH_EVENTS)[number];

export const notificationEventRules = pgTable(
  "notification_event_rules",
  {
    eventKey: text().primaryKey(),
    /** null = the event's code default for the channel; true / false = the office's choice. */
    inApp: boolean(),
    email: boolean(),
    sms: boolean(),
    whatsapp: boolean(),
    /** Staff phone push (STAFF_PUSH_EVENTS only); null = on for staff who picked the event. */
    push: boolean(),
    /** Staff events: only staff with one of these role keys (and the event's permission); empty = everyone with the permission. */
    staffRoleKeys: text().array().notNull().default(emptyTextArray),
    /** SMS, WhatsApp and phone push wait until quiet hours end (non-mandatory events only). */
    respectQuietHours: boolean().notNull().default(true),
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("notification_event_rules_updated_by_idx").on(t.updatedByUserId),
    check("notification_event_rules_key_chk", sql`char_length(${t.eventKey}) between 3 and 100`),
  ],
);

export const staffPushChoices = pgTable("staff_push_choices", {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** STAFF_PUSH_EVENTS the person picked (empty = no alerts). */
  events: text().array().notNull().default(emptyTextArray),
  ...timestamps,
});

export type NotificationEventRuleRow = typeof notificationEventRules.$inferSelect;
export type StaffPushChoiceRow = typeof staffPushChoices.$inferSelect;
