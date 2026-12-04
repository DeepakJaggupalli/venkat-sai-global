/**
 * Family contacts of workers abroad. Layer 29 — after worker_checkins (a message reports one safe check-in); before
 * help_requests (layer 30), whose family reports point at a contact here.
 * A travelling worker (CV at Visa, Ticket or Departed) names up to two family members. The worker's consent is kept on
 * the row: wording version, time, where it was given and who recorded it.
 * When the worker answers a safety check-in "reached safely: yes", each contact gets a short message. It is sent
 * automatically by SMS when SMS is switched on and configured; otherwise staff send it on WhatsApp (click-to-chat) from
 * /admin/family-contacts.
 * The family's private signed page (/family/<token>) shows the first name, the country and the date of the last safe
 * check-in. Its "We cannot reach them" button opens an item in the single staff help queue (help_requests, source
 * "family", familyContactId → this table, ON DELETE SET NULL).
 * Rows are hard-deleted when the worker removes a contact, and by the daily family_contacts.cleanup task
 * (Settings, Recruitment: family_contacts.keep_days after departure; 30 days after a CV leaves the travel stages).
 */
import { sql } from "drizzle-orm";
import { check, index, pgTable, smallint, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import type { Locale } from "@/i18n/config";

import { pk, timestamps, tstz } from "./_shared";
import { users } from "./core";
import { cvSubmissions } from "./cv-submissions";
import { workerCheckins } from "./worker-checkins";

/** Who the person is to the worker (labels: worker-family catalogue, relation.<value>). */
export const FAMILY_RELATIONS = ["wife", "husband", "mother", "father", "son", "daughter", "brother", "sister", "other_relative", "friend"] as const;
export type FamilyRelation = (typeof FAMILY_RELATIONS)[number];

/** How the family prefers to be messaged. WhatsApp always goes through staff (click-to-chat); SMS is automatic only when SMS is on. */
export const FAMILY_CONTACT_CHANNELS = ["whatsapp", "sms"] as const;
export type FamilyContactChannel = (typeof FAMILY_CONTACT_CHANNELS)[number];

/** Language of the messages and of the family page (the People Portal languages). */
export const FAMILY_CONTACT_LANGUAGES = ["en", "hi", "te"] as const satisfies readonly Locale[];
export type FamilyContactLanguage = (typeof FAMILY_CONTACT_LANGUAGES)[number];

/** Where the worker gave consent: their People Portal account, the private check-in page, or to staff (in person or by phone). */
export const FAMILY_CONSENT_SOURCES = ["talent_portal", "checkin_page", "staff"] as const;
export type FamilyConsentSource = (typeof FAMILY_CONSENT_SOURCES)[number];

export const workerFamilyContacts = pgTable(
  "worker_family_contacts",
  {
    id: pk(),
    cvSubmissionId: uuid()
      .notNull()
      .references(() => cvSubmissions.id, { onDelete: "cascade" }),
    /** 1 or 2. Unique together with the CV, so a CV has at most two contacts. */
    slot: smallint().notNull(),
    name: text().notNull(),
    relation: text({ enum: FAMILY_RELATIONS }).notNull(),
    /** E.164 mobile / WhatsApp number of the family member (never the worker's own number). */
    phone: text().notNull(),
    channel: text({ enum: FAMILY_CONTACT_CHANNELS }).notNull().default("whatsapp"),
    language: text({ enum: FAMILY_CONTACT_LANGUAGES }).notNull().default("en"),
    /** Version of the consent wording the worker agreed to (FAMILY_CONSENT_VERSION in src/modules/family-contacts/rules.ts). */
    consentVersion: text().notNull(),
    consentedAt: tstz().notNull().defaultNow(),
    consentSource: text({ enum: FAMILY_CONSENT_SOURCES }).notNull(),
    /**
     * The worker's own account (talent_portal), or the staff member who recorded the worker's consent (staff).
     * Null when added on the check-in page.
     */
    addedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Set when the family chose "Stop messages" on their page. No more messages are sent; the page and "We cannot reach them" keep working. */
    messagesStoppedAt: tstz(),
    ...timestamps,
  },
  (t) => [
    // The leading column of the (cv, slot) unique index serves the CV foreign key.
    uniqueIndex("worker_family_contacts_cv_slot_uq").on(t.cvSubmissionId, t.slot),
    uniqueIndex("worker_family_contacts_cv_phone_uq").on(t.cvSubmissionId, t.phone),
    index("worker_family_contacts_added_by_idx").on(t.addedByUserId),
    check("worker_family_contacts_slot_chk", sql`${t.slot} in (1, 2)`),
    check("worker_family_contacts_name_chk", sql`btrim(${t.name}) <> '' and char_length(${t.name}) <= 80`),
    check("worker_family_contacts_phone_chk", sql`${t.phone} ~ '^[+][1-9][0-9]{6,14}$'`),
    check("worker_family_contacts_consent_version_chk", sql`btrim(${t.consentVersion}) <> '' and char_length(${t.consentVersion}) <= 40`),
  ],
);

/** welcome = sent once when a contact is added (introduces Venkat Sai and the private page); checkin_safe = one per safe check-in. */
export const FAMILY_MESSAGE_KINDS = ["welcome", "checkin_safe"] as const;
export type FamilyMessageKind = (typeof FAMILY_MESSAGE_KINDS)[number];

/** How it goes out: automatic SMS through the notifications engine, or by staff on WhatsApp from the queue. */
export const FAMILY_MESSAGE_ROUTES = ["sms_auto", "staff_whatsapp"] as const;
export type FamilyMessageRoute = (typeof FAMILY_MESSAGE_ROUTES)[number];

/** to_send = waiting for staff; sent = handed to the SMS provider or sent by staff; cancelled = no longer needed (superseded, or the family stopped messages). */
export const FAMILY_MESSAGE_STATUSES = ["to_send", "sent", "cancelled"] as const;
export type FamilyMessageStatus = (typeof FAMILY_MESSAGE_STATUSES)[number];

/**
 * One row per contact and event: one welcome per contact and one message per (contact, safe check-in), so re-answers,
 * task re-runs and concurrent syncs never message a family twice (insert with onConflictDoNothing() without a target:
 * both unique indexes are partial). The text is not stored: it is rebuilt with a fresh signed link when it is sent, so
 * no message body or link sits in the database.
 */
export const workerFamilyMessages = pgTable(
  "worker_family_messages",
  {
    id: pk(),
    contactId: uuid()
      .notNull()
      .references(() => workerFamilyContacts.id, { onDelete: "cascade" }),
    kind: text({ enum: FAMILY_MESSAGE_KINDS }).notNull(),
    /** The safe check-in this message reports (kind checkin_safe only). */
    checkinId: uuid().references(() => workerCheckins.id, { onDelete: "cascade" }),
    route: text({ enum: FAMILY_MESSAGE_ROUTES }).notNull(),
    status: text({ enum: FAMILY_MESSAGE_STATUSES }).notNull().default("to_send"),
    sentAt: tstz(),
    /** Staff member who sent it on WhatsApp, or marked it done another way (null for automatic SMS). */
    sentByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    // Full index for the cascading contact FK (the unique indexes below are partial).
    index("worker_family_messages_contact_idx").on(t.contactId, t.createdAt),
    uniqueIndex("worker_family_messages_welcome_uq").on(t.contactId).where(sql`${t.kind} = 'welcome'`),
    uniqueIndex("worker_family_messages_checkin_uq").on(t.contactId, t.checkinId).where(sql`${t.checkinId} is not null`),
    index("worker_family_messages_status_idx").on(t.status, t.createdAt),
    index("worker_family_messages_checkin_idx").on(t.checkinId),
    index("worker_family_messages_sent_by_idx").on(t.sentByUserId),
    check("worker_family_messages_checkin_chk", sql`(${t.kind} = 'checkin_safe') = (${t.checkinId} is not null)`),
    check("worker_family_messages_sent_chk", sql`(${t.status} = 'sent') = (${t.sentAt} is not null)`),
  ],
);
