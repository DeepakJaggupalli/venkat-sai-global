/**
 * Call-back requests (site.callbacks). Layer 47 — after core (users), operations (leads, tasks) and cv_submissions (17);
 * imports nothing from a later layer.
 *
 * A visitor asks the office to phone them from the public "Request a call back" form (/call-back, en/hi/te; no account):
 * name, mobile number, a preferred time window, the language to speak and the topic, with a consent tick. Staff with
 * candidates.manage work the Call-backs queue in the Command Centre (new, due now, overdue, done): the number is masked
 * until revealed with candidates.view_contact (logDataAccess), each call is logged with an outcome, and one click makes a
 * staff task or a CV from the request. Employer enquiries may also create or attach a lead (leads.manage).
 * Never seeded. ipHash only (never the raw IP). The daily task deletes closed requests after callbacks.keep_days.
 */
import { sql } from "drizzle-orm";
import { boolean, check, index, jsonb, pgTable, smallint, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps, tstz } from "./_shared";
import { users } from "./core";
import { cvSubmissions } from "./cv-submissions";
import { leads, tasks } from "./operations";

/** India time, office days: morning 9:00 to 12:00, afternoon 12:00 to 15:00, evening 15:00 to 18:00, any = 9:00 to 18:00. */
export const CALLBACK_TIME_WINDOWS = ["morning", "afternoon", "evening", "any"] as const;
export type CallbackTimeWindow = (typeof CALLBACK_TIME_WINDOWS)[number];

/** The language the person wants to speak on the call ("other" = staff ask on the call). */
export const CALLBACK_LANGUAGES = ["en", "hi", "te", "other"] as const;
export type CallbackLanguage = (typeof CALLBACK_LANGUAGES)[number];

export const CALLBACK_TOPICS = ["job_abroad", "trade_test", "training", "employer", "other"] as const;
export type CallbackTopic = (typeof CALLBACK_TOPICS)[number];

/** open (new until the first call is logged) → closed. "follow_up" and "no_answer" keep it open with a new due time. */
export const CALLBACK_STATUSES = ["open", "closed"] as const;
export type CallbackStatus = (typeof CALLBACK_STATUSES)[number];

export const CALLBACK_OUTCOMES = ["reached", "no_answer", "wrong_number", "not_interested", "follow_up"] as const;
export type CallbackOutcome = (typeof CALLBACK_OUTCOMES)[number];

export const callbackRequests = pgTable(
  "callback_requests",
  {
    id: pk(),
    /** VSG-CBK-000123 — nextCode("CBK"). */
    code: text().notNull(),
    name: text().notNull(),
    /** E.164 mobile / WhatsApp number. Masked in the queue until revealed (logged). */
    phone: text().notNull(),
    timeWindow: text({ enum: CALLBACK_TIME_WINDOWS }).notNull().default("any"),
    language: text({ enum: CALLBACK_LANGUAGES }).notNull().default("en"),
    topic: text({ enum: CALLBACK_TOPICS }).notNull(),
    status: text({ enum: CALLBACK_STATUSES }).notNull().default("open"),
    /** Start of the window to call in (set from timeWindow on submit; a follow-up sets a new one). */
    dueAt: tstz().notNull(),
    /** End of that window: after it the request is overdue. */
    dueBy: tstz().notNull(),
    /** Outcome of the last logged call (null = nobody has called yet: "new"). */
    lastOutcome: text({ enum: CALLBACK_OUTCOMES }),
    attempts: smallint().notNull().default(0),
    lastCalledAt: tstz(),
    lastCalledByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    assignedToUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    closedAt: tstz(),
    closedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Staff-only note of the last call (never shown to the person). */
    staffNote: text(),
    /** Made from this request with one click. */
    cvSubmissionId: uuid().references(() => cvSubmissions.id, { onDelete: "set null" }),
    taskId: uuid().references(() => tasks.id, { onDelete: "set null" }),
    /** Employer enquiries: the lead it created or joined. */
    leadId: uuid().references(() => leads.id, { onDelete: "set null" }),
    consentToContact: boolean().notNull(),
    /** Version of the privacy notice shown on the form. */
    privacyNoticeVersion: text(),
    /** UI language of the form (en/hi/te). */
    locale: text(),
    /** Path of the page the form was opened from (contact, a job or a requirement page). */
    sourcePage: text(),
    ipHash: text(),
    /** Answers to the staff-defined extra questions of the form, by field key (src/db/schema/form-custom-fields.ts). */
    customAnswers: jsonb().$type<Record<string, string | number | boolean>>(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("callback_requests_code_uq").on(t.code),
    index("callback_requests_status_due_idx").on(t.status, t.dueAt),
    index("callback_requests_closed_idx").on(t.closedAt).where(sql`${t.status} = 'closed'`),
    index("callback_requests_phone_idx").on(t.phone),
    index("callback_requests_assignee_idx").on(t.assignedToUserId, t.status),
    index("callback_requests_called_by_idx").on(t.lastCalledByUserId),
    index("callback_requests_closed_by_idx").on(t.closedByUserId, t.closedAt),
    index("callback_requests_cv_idx").on(t.cvSubmissionId),
    index("callback_requests_task_idx").on(t.taskId),
    index("callback_requests_lead_idx").on(t.leadId),
    check("callback_requests_consent_chk", sql`${t.consentToContact} = true`),
    check("callback_requests_name_chk", sql`btrim(${t.name}) <> '' and char_length(${t.name}) <= 120`),
    check("callback_requests_due_chk", sql`${t.dueBy} >= ${t.dueAt}`),
    check("callback_requests_attempts_chk", sql`${t.attempts} >= 0`),
    check("callback_requests_closed_chk", sql`(${t.status} = 'closed') = (${t.closedAt} is not null)`),
    check("callback_requests_note_chk", sql`${t.staffNote} is null or char_length(${t.staffNote}) <= 1000`),
  ],
);
