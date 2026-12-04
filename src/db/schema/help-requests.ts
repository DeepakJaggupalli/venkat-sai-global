/**
 * Urgent help requests from workers abroad ("I need help"): the ONE staff queue for urgent problems. Layer 30 — after
 * cv_submissions (17) and worker_family_contacts (29); reads worker_checkins (26) without a foreign key.
 * A worker presses "I need help" on their private check-in link (/checkin/<code>, no sign-in) or in the People Portal
 * (/talent/need-help); a family member presses "We cannot reach them" on their private family page (/family/<token>,
 * source "family", inserted by the family-contacts module). Staff with candidates.manage are alerted at once (in-app and
 * email; SMS and WhatsApp when those channels are set up) and work the request at /admin/help-requests:
 * open → in_progress (someone took it) → resolved.
 * One open request per worker: pressing again (or a family report while one is open) adds to it
 * (help_request_events) instead of opening another.
 * Personal data the worker gives so we can reach them urgently; `ipHash` only (never the raw IP). The message, staff
 * notes, the outcome and the timeline are never shown back to the worker beyond "waiting / working on it / closed".
 */
import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { countryCode, createdAtOnly, emptyJsonObject, pk, timestamps, tstz } from "./_shared";
import { users } from "./core";
import { cvSubmissions } from "./cv-submissions";
import { countries } from "./taxonomy";
import { workerFamilyContacts } from "./worker-family-contacts";

/**
 * Where the request came from: the worker's private check-in link, their People Portal account, or a family member's
 * "We cannot reach them" report on the private family page (always with a CV, and the reporting contact while it exists).
 */
export const HELP_REQUEST_SOURCES = ["checkin_link", "talent_portal", "family"] as const;
export type HelpRequestSource = (typeof HELP_REQUEST_SOURCES)[number];

/** The problems a worker can pick with one tap (the worker forms offer only these). */
export const HELP_REQUEST_WORKER_KINDS = ["unsafe", "salary", "passport", "health", "conditions", "other"] as const;
/**
 * Every kind: the worker kinds plus lost_contact (a family report, source "family"). Pressing again with another choice
 * replaces the kind (the timeline keeps both).
 */
export const HELP_REQUEST_KINDS = [...HELP_REQUEST_WORKER_KINDS, "lost_contact"] as const;
export type HelpRequestKind = (typeof HELP_REQUEST_KINDS)[number];

export const HELP_REQUEST_STATUSES = ["open", "in_progress", "resolved"] as const;
export type HelpRequestStatus = (typeof HELP_REQUEST_STATUSES)[number];

/** What staff record when they resolve a request (staff only). */
export const HELP_REQUEST_OUTCOMES = ["helped", "referred", "no_contact", "not_needed"] as const;
export type HelpRequestOutcome = (typeof HELP_REQUEST_OUTCOMES)[number];

export const helpRequests = pgTable(
  "help_requests",
  {
    id: pk(),
    /** VSG-HLP-000123 — nextCode("HLP"). */
    code: text().notNull(),
    source: text({ enum: HELP_REQUEST_SOURCES }).notNull(),
    kind: text({ enum: HELP_REQUEST_KINDS }).notNull(),
    status: text({ enum: HELP_REQUEST_STATUSES }).notNull().default("open"),
    /**
     * The worker's CV: from the check-in link or the family page, or matched by the account's verified phone number
     * (trade, employer, travel date, check-ins). Required for sources checkin_link and family.
     */
    cvSubmissionId: uuid().references(() => cvSubmissions.id),
    /** People Portal account that pressed the button (null from a check-in link or a family page). Users are anonymised, never deleted. */
    requesterUserId: uuid().references(() => users.id),
    /** Family contact who reported "We cannot reach them" (source family). Set null when the contact is removed or cleaned up. */
    familyContactId: uuid().references(() => workerFamilyContacts.id, { onDelete: "set null" }),
    /** What happened, in the worker's (or family's) words (optional: the kind is enough for us to call). Plain text, staff only. */
    message: text(),
    /**
     * E.164 number to call now (often a local SIM abroad); the CV or account number when the worker leaves it empty.
     * Family reports store the worker's CV number (the family's number stays on worker_family_contacts).
     */
    contactPhone: text().notNull(),
    /** E.164 WhatsApp number, when different from contactPhone. */
    whatsappPhone: text(),
    /** Country the worker is in: their choice, else the CV's country. */
    countryCode: countryCode().references(() => countries.code),
    /** Language of the page used (en / hi / te), so staff call in a language the worker or family reads. */
    locale: text(),
    assignedToUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** First time someone took the request or was assigned it (time to first response). */
    acknowledgedAt: tstz(),
    /** Last alert sent to staff (new request, the worker pressing again, the reminder): repeat alerts are throttled. */
    lastAlertedAt: tstz().notNull().defaultNow(),
    /** Set once by the help_requests.remind task when nobody took the request in time. */
    remindedAt: tstz(),
    outcome: text({ enum: HELP_REQUEST_OUTCOMES }),
    /** What staff did, in a sentence or two (staff only). */
    resolutionNote: text(),
    resolvedAt: tstz(),
    resolvedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** HMAC of the submitter IP (abuse checks); never the raw IP. */
    ipHash: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("help_requests_code_uq").on(t.code),
    // One open request per worker and per account: two quick presses (or a family report) can never open two requests.
    uniqueIndex("help_requests_open_cv_uq").on(t.cvSubmissionId).where(sql`${t.status} <> 'resolved'`),
    uniqueIndex("help_requests_open_user_uq").on(t.requesterUserId).where(sql`${t.status} <> 'resolved'`),
    index("help_requests_status_idx").on(t.status, t.createdAt),
    index("help_requests_cv_idx").on(t.cvSubmissionId, t.createdAt),
    index("help_requests_requester_idx").on(t.requesterUserId, t.createdAt),
    index("help_requests_family_contact_idx").on(t.familyContactId, t.createdAt),
    index("help_requests_assignee_idx").on(t.assignedToUserId, t.status),
    index("help_requests_resolved_by_idx").on(t.resolvedByUserId),
    index("help_requests_country_idx").on(t.countryCode),
    check(
      "help_requests_owner_chk",
      sql`(${t.cvSubmissionId} is not null or ${t.requesterUserId} is not null) and (${t.source} <> 'checkin_link' or ${t.cvSubmissionId} is not null) and (${t.source} <> 'talent_portal' or ${t.requesterUserId} is not null) and (${t.source} <> 'family' or ${t.cvSubmissionId} is not null)`,
    ),
    check("help_requests_phones_chk", sql`${t.contactPhone} ~ '^[+][1-9][0-9]{6,14}$' and (${t.whatsappPhone} is null or ${t.whatsappPhone} ~ '^[+][1-9][0-9]{6,14}$')`),
    check(
      "help_requests_text_chk",
      sql`(${t.message} is null or char_length(${t.message}) <= 1000) and (${t.resolutionNote} is null or char_length(${t.resolutionNote}) <= 1000) and (${t.locale} is null or char_length(${t.locale}) <= 12)`,
    ),
    check(
      "help_requests_resolved_chk",
      sql`(${t.status} = 'resolved') = (${t.resolvedAt} is not null) and (${t.status} = 'resolved') = (${t.outcome} is not null) and (${t.status} <> 'resolved' or ${t.resolutionNote} is not null)`,
    ),
  ],
);

/**
 * Timeline actions. "assigned" with metadata.assigneeUserId null means unassigned. "family_report" = a family member
 * reported "We cannot reach them" while the worker already had an open request (merged into it).
 */
export const HELP_REQUEST_EVENT_ACTIONS = ["created", "worker_update", "family_report", "assigned", "note", "reminded", "resolved"] as const;
export type HelpRequestEventAction = (typeof HELP_REQUEST_EVENT_ACTIONS)[number];

/**
 * Timeline of a help request (append-only, staff only): what the worker or family added and what staff did.
 * metadata: { source } (created), { kind, previousKind, source } (worker_update), { familyContactId } (family_report),
 * { assigneeUserId } (assigned), { outcome } (resolved).
 */
export const helpRequestEvents = pgTable(
  "help_request_events",
  {
    id: pk(),
    helpRequestId: uuid()
      .notNull()
      .references(() => helpRequests.id, { onDelete: "cascade" }),
    action: text({ enum: HELP_REQUEST_EVENT_ACTIONS }).notNull(),
    /** Staff member who acted; null = the worker, the family or the system. */
    actorUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** A staff note, the resolution note, or what the worker or family added. */
    note: text(),
    metadata: jsonb().$type<Record<string, unknown>>().notNull().default(emptyJsonObject),
    ...createdAtOnly,
  },
  (t) => [
    index("help_request_events_request_idx").on(t.helpRequestId, t.createdAt),
    index("help_request_events_actor_idx").on(t.actorUserId),
    check("help_request_events_note_chk", sql`${t.note} is null or char_length(${t.note}) <= 1000`),
  ],
);
