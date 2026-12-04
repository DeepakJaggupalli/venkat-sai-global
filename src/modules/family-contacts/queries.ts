import "server-only";

import { and, asc, count, desc, eq, gte, inArray, isNotNull, max, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db, type DbOrTx } from "@/db";
import { countries, cvSubmissions, helpRequestEvents, helpRequests, users, workerCheckins, workerFamilyContacts, workerFamilyMessages } from "@/db/schema";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type {
  FamilyConsentSource,
  FamilyContactChannel,
  FamilyContactLanguage,
  FamilyMessageKind,
  FamilyMessageRoute,
  FamilyMessageStatus,
  FamilyRelation,
} from "@/db/schema/worker-family-contacts";
import { ActionError } from "@/lib/actions";
import { maskPhone } from "@/lib/format";
import { logDataAccess } from "@/modules/audit";
import { checkinDays } from "@/modules/checkins/service";
import { staffCan, type StaffContext } from "@/modules/identity/authz";

import { displayFirstName, FAMILY_CONTACT_CV_STATUSES, isFamilyStatus, MAX_FAMILY_CONTACTS, REPORT_COOLDOWN_HOURS } from "./rules";
import { readFamilyToken } from "./tokens";

/**
 * Reads for family contacts. Staff reads check candidates.view (card) or candidates.manage (queue); worker reads are
 * scoped by the account's VERIFIED phone number or by a check-in code; family reads by the signed link. Phone numbers
 * are masked everywhere except the worker's own People Portal page and, for staff with candidates.view_contact
 * (logged), the CV card.
 */

export type ContactRow = typeof workerFamilyContacts.$inferSelect;

function forbidden(): never {
  throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

/**
 * SQL condition: the joined worker_checkins row (not aliased) still says "reached safely: yes", and no later answered
 * check-in of the same CV says otherwise. Workers can change an answer, so a family is never told "safe" on news the
 * worker has since contradicted.
 */
export const checkinStillSafe = sql<boolean>`(${workerCheckins.reachedSafely} is true and not exists (select 1 from worker_checkins later where later.cv_submission_id = ${workerCheckins.cvSubmissionId} and later.answered_at > ${workerCheckins.answeredAt} and later.reached_safely is not true))`;

// ---------------------------------------------------------------------------
// Command Centre
// ---------------------------------------------------------------------------

export type FamilyCardContact = {
  id: string;
  name: string;
  relation: FamilyRelation;
  /** Full number with candidates.view_contact (logged), else masked. */
  phone: string;
  channel: FamilyContactChannel;
  language: FamilyContactLanguage;
  consentVersion: string;
  consentedAt: Date;
  consentSource: FamilyConsentSource;
  addedByName: string | null;
  messagesStoppedAt: Date | null;
  welcome: { id: string; status: FamilyMessageStatus; route: FamilyMessageRoute } | null;
};

export type FamilyCard = { cvSubmissionId: string; status: CvSubmissionStatus; travelling: boolean; canAdd: boolean; fullNumbers: boolean; contacts: FamilyCardContact[] };

/** The Family contacts card on a CV page (candidates.view). Null when the CV does not exist. */
export async function getFamilyCard(ctx: StaffContext, cvSubmissionId: string): Promise<FamilyCard | null> {
  if (!staffCan(ctx, "candidates.view")) forbidden();
  const [cv] = await db.select({ id: cvSubmissions.id, status: cvSubmissions.status }).from(cvSubmissions).where(eq(cvSubmissions.id, cvSubmissionId)).limit(1);
  if (!cv) return null;
  const welcome = alias(workerFamilyMessages, "welcome");
  const rows = await db
    .select({
      c: workerFamilyContacts,
      addedByName: users.displayName,
      welcomeId: welcome.id,
      welcomeStatus: welcome.status,
      welcomeRoute: welcome.route,
    })
    .from(workerFamilyContacts)
    .leftJoin(users, eq(users.id, workerFamilyContacts.addedByUserId))
    .leftJoin(welcome, and(eq(welcome.contactId, workerFamilyContacts.id), eq(welcome.kind, "welcome")))
    .where(eq(workerFamilyContacts.cvSubmissionId, cv.id))
    .orderBy(asc(workerFamilyContacts.slot));
  const fullNumbers = staffCan(ctx, "candidates.view_contact");
  for (const r of fullNumbers ? rows : []) {
    await logDataAccess({
      actorUserId: ctx.user.id,
      subjectType: "worker_family_contact",
      subjectId: r.c.id,
      dataCategory: "contact",
      accessType: "view",
      reason: "Family contacts on a CV",
      metadata: { cvSubmissionId: cv.id },
    });
  }
  const travelling = isFamilyStatus(cv.status);
  return {
    cvSubmissionId: cv.id,
    status: cv.status,
    travelling,
    canAdd: travelling && rows.length < MAX_FAMILY_CONTACTS,
    fullNumbers,
    contacts: rows.map((r) => ({
      id: r.c.id,
      name: r.c.name,
      relation: r.c.relation,
      phone: fullNumbers ? r.c.phone : maskPhone(r.c.phone),
      channel: r.c.channel,
      language: r.c.language,
      consentVersion: r.c.consentVersion,
      consentedAt: r.c.consentedAt,
      consentSource: r.c.consentSource,
      addedByName: r.addedByName,
      messagesStoppedAt: r.c.messagesStoppedAt,
      welcome: r.welcomeId && r.welcomeStatus && r.welcomeRoute ? { id: r.welcomeId, status: r.welcomeStatus, route: r.welcomeRoute } : null,
    })),
  };
}

export type FamilyQueueTab = "to_send" | "sent";

export type FamilyMessageItem = {
  id: string;
  kind: FamilyMessageKind;
  route: FamilyMessageRoute;
  status: FamilyMessageStatus;
  createdAt: Date;
  sentAt: Date | null;
  sentByName: string | null;
  checkinAnsweredAt: Date | null;
  /** checkin_safe only: false once the worker changed that answer or a later check-in says they are not safe. */
  checkinStillSafe: boolean;
  contact: { id: string; name: string; relation: FamilyRelation; phoneMasked: string; channel: FamilyContactChannel; language: FamilyContactLanguage; messagesStoppedAt: Date | null };
  cv: { id: string; name: string; code: string };
};

/** Staff queue (candidates.manage): To send oldest first, Sent newest first (up to 300). */
export async function listFamilyMessages(ctx: StaffContext, tab: FamilyQueueTab): Promise<FamilyMessageItem[]> {
  if (!staffCan(ctx, "candidates.manage")) forbidden();
  const rows = await db
    .select({
      m: workerFamilyMessages,
      contact: workerFamilyContacts,
      cvName: cvSubmissions.name,
      cvCode: cvSubmissions.code,
      sentByName: users.displayName,
      answeredAt: workerCheckins.answeredAt,
      stillSafe: checkinStillSafe,
    })
    .from(workerFamilyMessages)
    .innerJoin(workerFamilyContacts, eq(workerFamilyContacts.id, workerFamilyMessages.contactId))
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerFamilyContacts.cvSubmissionId))
    .leftJoin(users, eq(users.id, workerFamilyMessages.sentByUserId))
    .leftJoin(workerCheckins, eq(workerCheckins.id, workerFamilyMessages.checkinId))
    .where(eq(workerFamilyMessages.status, tab))
    .orderBy(tab === "to_send" ? asc(workerFamilyMessages.createdAt) : desc(workerFamilyMessages.sentAt))
    .limit(300);
  return rows.map((r) => ({
    id: r.m.id,
    kind: r.m.kind,
    route: r.m.route,
    status: r.m.status,
    createdAt: r.m.createdAt,
    sentAt: r.m.sentAt,
    sentByName: r.sentByName,
    checkinAnsweredAt: r.answeredAt,
    checkinStillSafe: r.m.kind === "checkin_safe" && r.stillSafe === true,
    contact: {
      id: r.contact.id,
      name: r.contact.name,
      relation: r.contact.relation,
      phoneMasked: maskPhone(r.contact.phone),
      channel: r.contact.channel,
      language: r.contact.language,
      messagesStoppedAt: r.contact.messagesStoppedAt,
    },
    cv: { id: r.contact.cvSubmissionId, name: r.cvName, code: r.cvCode },
  }));
}

export async function countFamilyMessagesByStatus(): Promise<Record<FamilyMessageStatus, number>> {
  const rows = await db.select({ status: workerFamilyMessages.status, n: count() }).from(workerFamilyMessages).groupBy(workerFamilyMessages.status);
  const out: Record<FamilyMessageStatus, number> = { to_send: 0, sent: 0, cancelled: 0 };
  for (const r of rows) out[r.status] = r.n;
  return out;
}

/** Messages waiting for staff (the Command Centre tile). */
export async function countFamilyMessagesToSend(): Promise<number> {
  const [row] = await db.select({ n: count() }).from(workerFamilyMessages).where(eq(workerFamilyMessages.status, "to_send"));
  return row?.n ?? 0;
}

// ---------------------------------------------------------------------------
// Workers: People Portal (verified phone) and check-in page (code)
// ---------------------------------------------------------------------------

/** The account fields that decide what the phone number may unlock (an unverified number links nothing). */
export type PhoneOwner = { phone: string | null; phoneVerifiedAt: Date | null };

export type TravellingCv = { id: string; code: string; name: string; phone: string; status: CvSubmissionStatus };

/** CVs at Visa, Ticket or Departed with the account's VERIFIED phone number, newest activity first. */
export async function findTravellingCvs(user: PhoneOwner): Promise<TravellingCv[]> {
  if (!user.phone || !user.phoneVerifiedAt) return [];
  return db
    .select({ id: cvSubmissions.id, code: cvSubmissions.code, name: cvSubmissions.name, phone: cvSubmissions.phone, status: cvSubmissions.status })
    .from(cvSubmissions)
    .where(and(eq(cvSubmissions.phone, user.phone), inArray(cvSubmissions.status, [...FAMILY_CONTACT_CV_STATUSES])))
    .orderBy(desc(sql`coalesce(${cvSubmissions.statusChangedAt}, ${cvSubmissions.createdAt})`), desc(cvSubmissions.id))
    .limit(5);
}

/** Every CV linked to the account by its verified phone number (any stage): what the worker may remove from. */
export async function linkedCvIds(user: PhoneOwner): Promise<string[]> {
  if (!user.phone || !user.phoneVerifiedAt) return [];
  const rows = await db.select({ id: cvSubmissions.id }).from(cvSubmissions).where(eq(cvSubmissions.phone, user.phone)).limit(50);
  return rows.map((r) => r.id);
}

/** The worker's own contacts (full numbers: the worker typed them) for the given CVs. */
export async function listOwnFamilyContacts(cvSubmissionIds: readonly string[]): Promise<ContactRow[]> {
  if (!cvSubmissionIds.length) return [];
  return db
    .select()
    .from(workerFamilyContacts)
    .where(inArray(workerFamilyContacts.cvSubmissionId, [...cvSubmissionIds]))
    .orderBy(asc(workerFamilyContacts.createdAt));
}

export type CheckinFamily = {
  cvSubmissionId: string;
  status: CvSubmissionStatus;
  canAdd: boolean;
  contacts: { id: string; name: string; relation: FamilyRelation; phoneMasked: string; channel: FamilyContactChannel; language: FamilyContactLanguage; messagesStoppedAt: Date | null; createdAt: Date }[];
};

/** The CV behind a check-in code (the code is the permission), or null. */
export async function checkinCv(code: string): Promise<{ id: string; name: string; phone: string; status: CvSubmissionStatus } | null> {
  if (!/^[0-9A-Z]{12}$/.test(code)) return null;
  const [row] = await db
    .select({ id: cvSubmissions.id, name: cvSubmissions.name, phone: cvSubmissions.phone, status: cvSubmissions.status })
    .from(workerCheckins)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .where(eq(workerCheckins.code, code))
    .limit(1);
  return row ?? null;
}

/** "Your family" on a check-in page: masked numbers only (anyone with the link sees this). */
export async function getCheckinFamily(code: string): Promise<CheckinFamily | null> {
  const cv = await checkinCv(code);
  if (!cv) return null;
  const contacts = await listOwnFamilyContacts([cv.id]);
  return {
    cvSubmissionId: cv.id,
    status: cv.status,
    canAdd: isFamilyStatus(cv.status) && contacts.length < MAX_FAMILY_CONTACTS,
    contacts: contacts.map((c) => ({ id: c.id, name: c.name, relation: c.relation, phoneMasked: maskPhone(c.phone), channel: c.channel, language: c.language, messagesStoppedAt: c.messagesStoppedAt, createdAt: c.createdAt })),
  };
}

// ---------------------------------------------------------------------------
// Family page (/family/<token>)
// ---------------------------------------------------------------------------

/**
 * When this contact last reported "We cannot reach them" since `since`: a queue row it opened, or a report added to a
 * request that was already open (help_request_events, found through the worker's requests).
 */
export async function lastFamilyReportAt(contact: { id: string; cvSubmissionId: string }, since: Date, executor: DbOrTx = db): Promise<Date | null> {
  const [opened] = await executor
    .select({ at: max(helpRequests.createdAt) })
    .from(helpRequests)
    .where(and(eq(helpRequests.familyContactId, contact.id), gte(helpRequests.createdAt, since)));
  const [merged] = await executor
    .select({ at: max(helpRequestEvents.createdAt) })
    .from(helpRequestEvents)
    .innerJoin(helpRequests, eq(helpRequests.id, helpRequestEvents.helpRequestId))
    .where(
      and(
        eq(helpRequests.cvSubmissionId, contact.cvSubmissionId),
        eq(helpRequestEvents.action, "family_report"),
        sql`${helpRequestEvents.metadata}->>'familyContactId' = ${contact.id}`,
        gte(helpRequestEvents.createdAt, since),
      ),
    );
  const times = [opened?.at, merged?.at].filter((d): d is Date => d instanceof Date);
  return times.length ? new Date(Math.max(...times.map((d) => d.getTime()))) : null;
}

export type FamilyPage = {
  contactId: string;
  cvSubmissionId: string;
  familyName: string;
  relation: FamilyRelation;
  language: FamilyContactLanguage;
  messagesStoppedAt: Date | null;
  /** First name only (initials skipped). */
  workerFirstName: string;
  countryCode: string | null;
  countryName: string | null;
  departed: boolean;
  lastSafeAt: Date | null;
  /** Days after travel of the first check-in (Settings, Recruitment). */
  firstCheckinDay: number;
  /** A report in the last REPORT_COOLDOWN_HOURS, if any. */
  reportedAt: Date | null;
};

/**
 * What the family page may show: names, country, whether the worker travelled and the last SAFE check-in. Never the
 * employer, check-in answers, help requests or phone numbers. Null for a bad link or a removed contact.
 */
export async function getFamilyPage(token: string, now: Date = new Date()): Promise<FamilyPage | null> {
  const claims = readFamilyToken(token);
  if (!claims) return null;
  const [row] = await db
    .select({ c: workerFamilyContacts, workerName: cvSubmissions.name, status: cvSubmissions.status, countryCode: cvSubmissions.preferredCountryCode, countryName: countries.name })
    .from(workerFamilyContacts)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerFamilyContacts.cvSubmissionId))
    .leftJoin(countries, eq(countries.code, cvSubmissions.preferredCountryCode))
    .where(eq(workerFamilyContacts.id, claims.contactId))
    .limit(1);
  if (!row) return null;
  const [[safe], days, reportedAt] = await Promise.all([
    db
      .select({ at: max(workerCheckins.answeredAt) })
      .from(workerCheckins)
      .where(and(eq(workerCheckins.cvSubmissionId, row.c.cvSubmissionId), eq(workerCheckins.reachedSafely, true), isNotNull(workerCheckins.answeredAt))),
    checkinDays(),
    lastFamilyReportAt({ id: row.c.id, cvSubmissionId: row.c.cvSubmissionId }, new Date(now.getTime() - REPORT_COOLDOWN_HOURS * 3_600_000)),
  ]);
  return {
    contactId: row.c.id,
    cvSubmissionId: row.c.cvSubmissionId,
    familyName: row.c.name,
    relation: row.c.relation,
    language: row.c.language,
    messagesStoppedAt: row.c.messagesStoppedAt,
    workerFirstName: displayFirstName(row.workerName),
    countryCode: row.countryCode,
    countryName: row.countryName,
    departed: row.status === "departed",
    lastSafeAt: safe?.at ?? null,
    firstCheckinDay: days[0] ?? 7,
    reportedAt,
  };
}
