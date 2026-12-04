import "server-only";

import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, ne, not, notInArray, or, sql, type SQL } from "drizzle-orm";

import { whatsappHref } from "@/config/contact";
import { intlLocale } from "@/components/jobs/labels";
import { db, type DbOrTx } from "@/db";
import { countries, cvSubmissions, helpRequestEvents, helpRequests, workerCheckins, workerFamilyContacts, workerFamilyMessages } from "@/db/schema";
import type { Locale } from "@/i18n/config";
import { ActionError } from "@/lib/actions";
import { nextCode } from "@/lib/codes";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit";
import { remindAfterMinutes } from "@/modules/help-requests/rules";
import { REMIND_TASK as HELP_REMIND_TASK } from "@/modules/help-requests/service";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { notify, notifyStaff } from "@/modules/notifications";
import { getSetting } from "@/modules/settings";
import { featureOff, featureOn } from "@/modules/settings/feature-gate";
import { enqueueTask } from "@/server/tasks/queue";

import { familyT } from "./i18n";
import { checkinCv, checkinStillSafe, findTravellingCvs, lastFamilyReportAt, linkedCvIds, type PhoneOwner } from "./queries";
import {
  autoSmsAllowed,
  chooseRoute,
  DEFAULT_KEEP_DAYS,
  displayFirstName,
  FAMILY_CONSENT_VERSION,
  FAMILY_CONTACT_CV_STATUSES,
  familyMessageText,
  HELP_QUEUE_PATH,
  isFamilyStatus,
  isoDateIn,
  KEEP_DAYS_MAX,
  KEEP_DAYS_MIN,
  nextFreeSlot,
  NOT_TRAVELLING_GRACE_DAYS,
  REPORT_COOLDOWN_HOURS,
  retentionVerdict,
  SYNC_WINDOW_DAYS,
} from "./rules";
import type { FamilyContactInput } from "./schemas";
import { issueFamilyLink, readFamilyToken } from "./tokens";

/**
 * Family contacts of workers abroad: writes and business rules. Messages for ActionErrors are worker-family catalogue
 * keys (the action wrappers translate them; staff get English). Staff calls are re-checked here (candidates.manage);
 * worker calls are scoped by the verified phone number or the check-in code; family calls by the signed link.
 */

const DAY_MS = 86_400_000;
const PERMISSION = "candidates.manage" as const;

export type StaffActor = { source: "staff"; ctx: StaffContext };
export type TalentActor = { source: "talent_portal"; user: { id: string } & PhoneOwner };
export type CheckinActor = { source: "checkin_page"; code: string; ipHash: string | null };
export type FamilyActor = StaffActor | TalentActor | CheckinActor;

function staffOnly(ctx: StaffContext): void {
  if (!staffCan(ctx, PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

/** Both switches: family contacts report safety check-ins, so they need check-ins on as well. */
export async function assertFamilyOn(): Promise<void> {
  if (await featureOff("ops.worker_checkins", "ops.family_contacts")) throw new ActionError("errors.off", { code: "feature_off" });
}

/** Settings, Recruitment: days after departure before contacts are deleted (and the lifetime of a family link). */
export async function familyKeepDays(): Promise<number> {
  const value = Number(await getSetting("family_contacts.keep_days").catch(() => DEFAULT_KEEP_DAYS));
  return Number.isInteger(value) && value >= KEEP_DAYS_MIN && value <= KEEP_DAYS_MAX ? value : DEFAULT_KEEP_DAYS;
}

/** SMS goes out automatically only when SMS is switched on and, in production, a real provider is configured. */
export async function autoSmsAvailable(): Promise<boolean> {
  const e = env();
  return autoSmsAllowed({ smsSwitchOn: await featureOn("notifications.sms"), smsProvider: e.SMS_PROVIDER, production: e.NODE_ENV === "production" });
}

async function limit(key: string, max: number, windowSeconds: number): Promise<void> {
  if (!(await rateLimit(key, max, windowSeconds)).allowed) throw new ActionError("errors.tooMany", { code: "rate_limited" });
}

/** PostgreSQL error code / constraint (drizzle wraps driver errors in `cause`). */
function pgError(error: unknown): { code?: string; constraint?: string } {
  for (const c of [error, (error as { cause?: unknown })?.cause]) {
    if (c && typeof c === "object" && "code" in c) {
      const e = c as { code?: unknown; constraint?: unknown };
      return { code: typeof e.code === "string" ? e.code : undefined, constraint: typeof e.constraint === "string" ? e.constraint : undefined };
    }
  }
  return {};
}

function auditActor(actor: FamilyActor): { actorUserId: string | null; actorType: "staff" | "user" | "anonymous" } {
  if (actor.source === "staff") return { actorUserId: actor.ctx.user.id, actorType: "staff" };
  if (actor.source === "talent_portal") return { actorUserId: actor.user.id, actorType: "user" };
  return { actorUserId: null, actorType: "anonymous" };
}

const duplicate = () => new ActionError("errors.duplicate", { code: "duplicate", fieldErrors: { phone: ["errors.duplicate"] } });
const full = () => new ActionError("errors.full", { code: "full" });

// ---------------------------------------------------------------------------
// Adding and removing contacts (worker, check-in page, staff)
// ---------------------------------------------------------------------------

/** Which CV an add is for: the staff member's choice, the newest travelling CV of the account, or the check-in's CV. */
async function targetCv(actor: (StaffActor & { cvSubmissionId: string }) | TalentActor | CheckinActor): Promise<string> {
  if (actor.source === "staff") {
    staffOnly(actor.ctx);
    return actor.cvSubmissionId;
  }
  if (actor.source === "talent_portal") {
    if (!actor.user.phone || !actor.user.phoneVerifiedAt) throw new ActionError("page.verifyPhone", { code: "phone_not_verified" });
    const [cv] = await findTravellingCvs(actor.user);
    if (!cv) throw new ActionError("errors.notTravelling", { code: "not_travelling" });
    return cv.id;
  }
  await limit(`family-checkin:${actor.ipHash ?? "unknown"}`, 10, 3600);
  const cv = await checkinCv(actor.code);
  if (!cv) throw new ActionError("errors.linkInvalid", { code: "not_found" });
  return cv.id;
}

export type AddedFamilyContact = { id: string; cvSubmissionId: string; messageId: string; route: "sms_auto" | "staff_whatsapp" };

/**
 * Add a family contact with the worker's consent (wording version FAMILY_CONSENT_VERSION) and queue its welcome
 * message: automatic SMS when available for an SMS contact, otherwise a WhatsApp message for staff. The CV row is
 * locked so two quick adds cannot take the same slot; the database enforces two contacts and one number per CV.
 */
export async function addFamilyContact(input: FamilyContactInput, actor: (StaffActor & { cvSubmissionId: string }) | TalentActor | CheckinActor): Promise<AddedFamilyContact> {
  await assertFamilyOn();
  if (!input.consent) throw new ActionError("errors.consent", { fieldErrors: { consent: ["errors.consent"] } });
  const cvSubmissionId = await targetCv(actor);
  const [autoSms, keepDays] = await Promise.all([autoSmsAvailable(), familyKeepDays()]);
  const who = auditActor(actor);
  const now = new Date();
  try {
    return await db.transaction(async (tx) => {
      const [cv] = await tx
        .select({ id: cvSubmissions.id, name: cvSubmissions.name, phone: cvSubmissions.phone, status: cvSubmissions.status })
        .from(cvSubmissions)
        .where(eq(cvSubmissions.id, cvSubmissionId))
        .for("update")
        .limit(1);
      if (!cv) throw new ActionError("errors.notFound", { code: "not_found" });
      if (!isFamilyStatus(cv.status)) throw new ActionError("errors.notTravelling", { code: "not_travelling" });
      if (input.phone === cv.phone) throw new ActionError("errors.ownNumber", { code: "own_number", fieldErrors: { phone: ["errors.ownNumber"] } });
      const existing = await tx.select({ slot: workerFamilyContacts.slot, phone: workerFamilyContacts.phone }).from(workerFamilyContacts).where(eq(workerFamilyContacts.cvSubmissionId, cv.id));
      if (existing.some((c) => c.phone === input.phone)) throw duplicate();
      const slot = nextFreeSlot(existing.map((c) => c.slot));
      if (!slot) throw full();

      const [contact] = await tx
        .insert(workerFamilyContacts)
        .values({
          cvSubmissionId: cv.id,
          slot,
          name: input.name,
          relation: input.relation,
          phone: input.phone,
          channel: input.channel,
          language: input.language,
          consentVersion: FAMILY_CONSENT_VERSION,
          consentedAt: now,
          consentSource: actor.source,
          addedByUserId: who.actorUserId,
        })
        .returning({ id: workerFamilyContacts.id });
      const route = chooseRoute(input.channel, autoSms);
      const sent = route === "sms_auto";
      const [message] = await tx
        .insert(workerFamilyMessages)
        .values({ contactId: contact!.id, kind: "welcome", route, status: sent ? "sent" : "to_send", sentAt: sent ? now : null })
        .returning({ id: workerFamilyMessages.id });
      if (sent) {
        await notify(
          {
            event: "family.contact_added",
            recipients: [{ phone: input.phone, locale: input.language }],
            data: { familyName: input.name, workerFirstName: displayFirstName(cv.name) },
            link: issueFamilyLink(contact!.id, keepDays).path,
            dedupeKey: `family-msg:${message!.id}`,
          },
          { tx },
        );
      }
      // Never the name or the number: the audit log keeps the consent evidence only.
      await audit({
        tx,
        ...who,
        action: "family_contact.added",
        entityType: "worker_family_contact",
        entityId: contact!.id,
        metadata: { cvSubmissionId: cv.id, source: actor.source, consentVersion: FAMILY_CONSENT_VERSION, relation: input.relation, channel: input.channel, language: input.language },
      });
      return { id: contact!.id, cvSubmissionId: cv.id, messageId: message!.id, route };
    });
  } catch (error) {
    const e = pgError(error);
    if (e.code === "23505" && e.constraint === "worker_family_contacts_cv_phone_uq") throw duplicate();
    if (e.code === "23505" && e.constraint === "worker_family_contacts_cv_slot_uq") throw full();
    throw error;
  }
}

/**
 * Remove a contact (hard delete: its messages go too, a help request keeps no link to it, and its family links stop
 * working at once). Workers may only remove contacts of their own CVs (verified phone) or of the check-in's CV.
 */
export async function removeFamilyContact(contactId: string, actor: FamilyActor): Promise<{ cvSubmissionId: string }> {
  let scope: SQL | undefined;
  if (actor.source === "staff") {
    staffOnly(actor.ctx);
  } else if (actor.source === "talent_portal") {
    const ids = await linkedCvIds(actor.user);
    if (!ids.length) throw new ActionError("errors.notFound", { code: "not_found" });
    scope = inArray(workerFamilyContacts.cvSubmissionId, ids);
  } else {
    await limit(`family-checkin:${actor.ipHash ?? "unknown"}`, 10, 3600);
    const cv = await checkinCv(actor.code);
    if (!cv) throw new ActionError("errors.linkInvalid", { code: "not_found" });
    scope = eq(workerFamilyContacts.cvSubmissionId, cv.id);
  }
  const [row] = await db
    .delete(workerFamilyContacts)
    .where(and(eq(workerFamilyContacts.id, contactId), scope))
    .returning({ id: workerFamilyContacts.id, cvSubmissionId: workerFamilyContacts.cvSubmissionId });
  if (!row) throw new ActionError("errors.notFound", { code: "not_found" });
  await audit({ ...auditActor(actor), action: "family_contact.removed", entityType: "worker_family_contact", entityId: row.id, metadata: { cvSubmissionId: row.cvSubmissionId, by: actor.source, reason: "removed" } });
  return { cvSubmissionId: row.cvSubmissionId };
}

// ---------------------------------------------------------------------------
// Safe check-in messages (polled: no hook in the check-ins module)
// ---------------------------------------------------------------------------

type SafePair = {
  checkinId: string;
  answeredAt: Date;
  contactId: string;
  channel: "whatsapp" | "sms";
  language: Locale;
  familyName: string;
  phone: string;
  workerName: string;
};

/** One message for one (contact, safe check-in); a newer one cancels unsent older ones. True when it was kept. */
async function createSafeMessage(pair: SafePair, autoSms: boolean, keepDays: number, now: Date): Promise<boolean> {
  return db.transaction(async (tx) => {
    // Locked so a "Stop messages" at the same moment cannot be overtaken.
    const [contact] = await tx.select({ stoppedAt: workerFamilyContacts.messagesStoppedAt }).from(workerFamilyContacts).where(eq(workerFamilyContacts.id, pair.contactId)).for("update").limit(1);
    if (!contact || contact.stoppedAt) return false;
    const [message] = await tx
      .insert(workerFamilyMessages)
      .values({ contactId: pair.contactId, kind: "checkin_safe", checkinId: pair.checkinId, route: chooseRoute(pair.channel, autoSms), status: "to_send" })
      .onConflictDoNothing()
      .returning({ id: workerFamilyMessages.id, route: workerFamilyMessages.route });
    if (!message) return false;
    // Only the latest safe news is worth sending: families never get a burst of stale messages.
    const [latest] = await tx
      .select({ id: workerFamilyMessages.id })
      .from(workerFamilyMessages)
      .innerJoin(workerCheckins, eq(workerCheckins.id, workerFamilyMessages.checkinId))
      .where(and(eq(workerFamilyMessages.contactId, pair.contactId), eq(workerFamilyMessages.kind, "checkin_safe"), ne(workerFamilyMessages.status, "cancelled")))
      .orderBy(sql`${workerCheckins.answeredAt} desc nulls last`, desc(workerFamilyMessages.createdAt))
      .limit(1);
    if (latest && latest.id !== message.id) {
      await tx.update(workerFamilyMessages).set({ status: "cancelled", updatedAt: now }).where(eq(workerFamilyMessages.id, message.id));
      return false;
    }
    await tx
      .update(workerFamilyMessages)
      .set({ status: "cancelled", updatedAt: now })
      .where(and(eq(workerFamilyMessages.contactId, pair.contactId), eq(workerFamilyMessages.kind, "checkin_safe"), eq(workerFamilyMessages.status, "to_send"), ne(workerFamilyMessages.id, message.id)));
    if (message.route === "sms_auto") {
      await tx.update(workerFamilyMessages).set({ status: "sent", sentAt: now, updatedAt: now }).where(eq(workerFamilyMessages.id, message.id));
      await notify(
        {
          event: "family.checkin_safe",
          recipients: [{ phone: pair.phone, locale: pair.language }],
          data: { familyName: pair.familyName, workerFirstName: displayFirstName(pair.workerName), checkinDate: isoDateIn(pair.answeredAt, env().DEFAULT_TIMEZONE) },
          link: issueFamilyLink(pair.contactId, keepDays).path,
          dedupeKey: `family-msg:${message.id}`,
        },
        { tx },
      );
    }
    return true;
  });
}

/**
 * Cancel waiting safe check-in messages whose check-in no longer says the worker is safe: the worker changed the answer,
 * or a later check-in says they are not safe. A "no" never reaches the family as good news.
 */
async function cancelContradictedMessages(now: Date): Promise<number> {
  const contradicted = db
    .select({ id: workerFamilyMessages.id })
    .from(workerFamilyMessages)
    .innerJoin(workerCheckins, eq(workerCheckins.id, workerFamilyMessages.checkinId))
    .where(and(eq(workerFamilyMessages.kind, "checkin_safe"), eq(workerFamilyMessages.status, "to_send"), not(checkinStillSafe)));
  const rows = await db
    .update(workerFamilyMessages)
    .set({ status: "cancelled", updatedAt: now })
    .where(and(eq(workerFamilyMessages.status, "to_send"), inArray(workerFamilyMessages.id, contradicted)))
    .returning({ id: workerFamilyMessages.id });
  return rows.length;
}

/**
 * Create the family messages for check-ins answered "reached safely: yes" in the last SYNC_WINDOW_DAYS days (idempotent:
 * one message per contact and check-in), after cancelling waiting ones the worker has since contradicted. Contacts whose
 * family stopped messages get none. Returns how many were made.
 */
export async function syncSafeCheckinMessages(now: Date = new Date()): Promise<number> {
  if (await featureOff("ops.worker_checkins", "ops.family_contacts")) return 0;
  const cancelled = await cancelContradictedMessages(now);
  if (cancelled) logger.info("family contacts: waiting safe check-in messages cancelled, the worker no longer says they are safe", { cancelled });
  const rows = await db
    .select({
      checkinId: workerCheckins.id,
      answeredAt: workerCheckins.answeredAt,
      contactId: workerFamilyContacts.id,
      channel: workerFamilyContacts.channel,
      language: workerFamilyContacts.language,
      familyName: workerFamilyContacts.name,
      phone: workerFamilyContacts.phone,
      workerName: cvSubmissions.name,
    })
    .from(workerCheckins)
    .innerJoin(workerFamilyContacts, eq(workerFamilyContacts.cvSubmissionId, workerCheckins.cvSubmissionId))
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .where(
      and(
        checkinStillSafe,
        isNotNull(workerCheckins.answeredAt),
        gte(workerCheckins.answeredAt, new Date(now.getTime() - SYNC_WINDOW_DAYS * DAY_MS)),
        isNull(workerFamilyContacts.messagesStoppedAt),
        sql`not exists (select 1 from worker_family_messages m where m.contact_id = ${workerFamilyContacts.id} and m.checkin_id = ${workerCheckins.id})`,
      ),
    )
    .orderBy(asc(workerCheckins.answeredAt))
    .limit(500);
  if (!rows.length) return 0;
  const [autoSms, keepDays] = await Promise.all([autoSmsAvailable(), familyKeepDays()]);
  let created = 0;
  for (const r of rows) {
    if (await createSafeMessage({ ...r, answeredAt: r.answeredAt!, language: r.language }, autoSms, keepDays, now)) created += 1;
  }
  if (created) logger.info("family contacts: safe check-in messages created", { created });
  return created;
}

export async function syncFamilyMessagesQuietly(): Promise<void> {
  try {
    await syncSafeCheckinMessages();
  } catch (error) {
    logger.warn("family contacts: sync failed", { error });
  }
}

// ---------------------------------------------------------------------------
// Staff: sending
// ---------------------------------------------------------------------------

/**
 * "Send on WhatsApp": marks a waiting message as sent (once; sending again keeps the first time) and returns the
 * wa.me link with the text in the family's language and a fresh private link. Refused for cancelled messages, for
 * families who stopped messages, and for a safe check-in the worker has since contradicted (a waiting one is cancelled).
 */
export async function sendFamilyMessage(ctx: StaffContext, messageId: string, now: Date = new Date()): Promise<string> {
  staffOnly(ctx);
  await assertFamilyOn();
  const [row] = await db
    .select({ m: workerFamilyMessages, contact: workerFamilyContacts, workerName: cvSubmissions.name, answeredAt: workerCheckins.answeredAt, stillSafe: checkinStillSafe })
    .from(workerFamilyMessages)
    .innerJoin(workerFamilyContacts, eq(workerFamilyContacts.id, workerFamilyMessages.contactId))
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerFamilyContacts.cvSubmissionId))
    .leftJoin(workerCheckins, eq(workerCheckins.id, workerFamilyMessages.checkinId))
    .where(eq(workerFamilyMessages.id, messageId))
    .limit(1);
  if (!row) throw new ActionError("Message not found.", { code: "not_found" });
  if (row.m.status === "cancelled") throw new ActionError("This message was cancelled (a newer one replaced it, or the family stopped messages).", { code: "invalid_state" });
  if (row.contact.messagesStoppedAt) throw new ActionError("The family stopped these messages on their page.", { code: "stopped" });
  if (row.m.kind === "checkin_safe" && row.stillSafe !== true) {
    await db
      .update(workerFamilyMessages)
      .set({ status: "cancelled", updatedAt: now })
      .where(and(eq(workerFamilyMessages.id, row.m.id), eq(workerFamilyMessages.status, "to_send")));
    throw new ActionError("The worker's latest check-in no longer says they are safe, so this message is not sent.", { code: "invalid_state" });
  }
  if (row.m.status === "to_send") {
    await db
      .update(workerFamilyMessages)
      .set({ status: "sent", sentAt: now, sentByUserId: ctx.user.id, updatedAt: now })
      .where(and(eq(workerFamilyMessages.id, row.m.id), eq(workerFamilyMessages.status, "to_send")));
  }
  const language = row.contact.language;
  const date = row.answeredAt ? formatDate(row.answeredAt, { timeZone: env().DEFAULT_TIMEZONE, locale: intlLocale(language) }) : undefined;
  const { url } = issueFamilyLink(row.contact.id, await familyKeepDays());
  const text = familyMessageText(familyT(language), row.m.kind, { familyName: row.contact.name, workerName: displayFirstName(row.workerName), date, url });
  await audit({
    actorUserId: ctx.user.id,
    actorType: "staff",
    action: "family_message.sent",
    entityType: "worker_family_message",
    entityId: row.m.id,
    metadata: { via: "whatsapp", kind: row.m.kind, cvSubmissionId: row.contact.cvSubmissionId, again: row.m.status === "sent" },
  });
  return whatsappHref(text, row.contact.phone);
}

/** "Done another way" (a call, a message from a staff phone): the message leaves To send. */
export async function markFamilyMessageDone(ctx: StaffContext, messageId: string, now: Date = new Date()): Promise<void> {
  staffOnly(ctx);
  await assertFamilyOn();
  const [row] = await db
    .update(workerFamilyMessages)
    .set({ status: "sent", sentAt: now, sentByUserId: ctx.user.id, updatedAt: now })
    .where(and(eq(workerFamilyMessages.id, messageId), eq(workerFamilyMessages.status, "to_send")))
    .returning({ id: workerFamilyMessages.id, kind: workerFamilyMessages.kind });
  if (!row) throw new ActionError("Only a message waiting under To send can be marked done.", { code: "invalid_state" });
  await audit({ actorUserId: ctx.user.id, actorType: "staff", action: "family_message.sent", entityType: "worker_family_message", entityId: row.id, metadata: { via: "other", kind: row.kind } });
}

// ---------------------------------------------------------------------------
// The family (signed link)
// ---------------------------------------------------------------------------

/** "Stop messages" / "Start messages again" on the family page. Stopping also cancels messages not sent yet. */
export async function setFamilyMessagesStopped(token: string, stop: boolean, meta: { ipHash: string | null }, now: Date = new Date()): Promise<{ stopped: boolean }> {
  await limit(`family-messages:${meta.ipHash ?? "unknown"}`, 20, 3600);
  const claims = readFamilyToken(token);
  if (!claims) throw new ActionError("errors.linkInvalid", { code: "not_found" });
  return db.transaction(async (tx) => {
    const [contact] = await tx.select({ id: workerFamilyContacts.id, stoppedAt: workerFamilyContacts.messagesStoppedAt }).from(workerFamilyContacts).where(eq(workerFamilyContacts.id, claims.contactId)).for("update").limit(1);
    if (!contact) throw new ActionError("errors.linkInvalid", { code: "not_found" });
    if (stop === Boolean(contact.stoppedAt)) return { stopped: stop };
    await tx.update(workerFamilyContacts).set({ messagesStoppedAt: stop ? now : null, updatedAt: now }).where(eq(workerFamilyContacts.id, contact.id));
    if (stop) {
      await tx
        .update(workerFamilyMessages)
        .set({ status: "cancelled", updatedAt: now })
        .where(and(eq(workerFamilyMessages.contactId, contact.id), eq(workerFamilyMessages.status, "to_send")));
    }
    await audit({ tx, actorUserId: null, actorType: "anonymous", action: stop ? "family_contact.messages_stopped" : "family_contact.messages_resumed", entityType: "worker_family_contact", entityId: contact.id });
    return { stopped: stop };
  });
}

export type FamilyReportResult = { reportedAt: Date | null; alreadyReportedAt: Date | null };

/**
 * "We cannot reach them": one item in the single staff help queue (help_requests, source family), at most once per
 * contact per REPORT_COOLDOWN_HOURS. When the worker already has an open request, the report is added to it. Staff are
 * alerted (in-app and email) without the family's number or message: they read those in the queue after signing in.
 */
export async function openFamilyReport(token: string, input: { message?: string; locale: Locale }, meta: { ipHash: string | null }, now: Date = new Date()): Promise<FamilyReportResult> {
  if (await featureOff("ops.help_requests")) throw new ActionError("errors.off", { code: "feature_off" });
  await limit(`family-report:${meta.ipHash ?? "unknown"}`, 5, 3600);
  const claims = readFamilyToken(token);
  if (!claims) throw new ActionError("errors.linkInvalid", { code: "not_found" });
  const message = input.message?.trim() || null;
  const remindMinutes = remindAfterMinutes(await getSetting("help_requests.remind_after_minutes").catch(() => null));
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        contactId: workerFamilyContacts.id,
        relation: workerFamilyContacts.relation,
        cvSubmissionId: cvSubmissions.id,
        workerName: cvSubmissions.name,
        cvCode: cvSubmissions.code,
        phone: cvSubmissions.phone,
        countryCode: cvSubmissions.preferredCountryCode,
        countryName: countries.name,
      })
      .from(workerFamilyContacts)
      .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerFamilyContacts.cvSubmissionId))
      .leftJoin(countries, eq(countries.code, cvSubmissions.preferredCountryCode))
      .where(eq(workerFamilyContacts.id, claims.contactId))
      .for("update", { of: workerFamilyContacts })
      .limit(1);
    if (!row) throw new ActionError("errors.linkInvalid", { code: "not_found" });
    // Checked under the contact lock, so two quick presses never open two reports.
    const already = await lastFamilyReportAt({ id: row.contactId, cvSubmissionId: row.cvSubmissionId }, new Date(now.getTime() - REPORT_COOLDOWN_HOURS * 3_600_000), tx);
    if (already) return { reportedAt: null, alreadyReportedAt: already };

    const { id: helpRequestId, merged } = await openOrJoinHelpRequest(tx, { ...row, message, locale: input.locale, ipHash: meta.ipHash });
    if (!merged) {
      // Like every new help request: the team is reminded once if nobody takes it in time (the help queue's task).
      await enqueueTask(HELP_REMIND_TASK, { helpRequestId }, { runAt: new Date(now.getTime() + remindMinutes * 60_000), dedupeKey: `${HELP_REMIND_TASK}:${helpRequestId}`, tx });
    }
    const [event] = await tx
      .insert(helpRequestEvents)
      .values(
        merged
          ? { helpRequestId, action: "family_report", note: message, metadata: { familyContactId: row.contactId } }
          : { helpRequestId, action: "created", metadata: { source: "family", familyContactId: row.contactId } },
      )
      .returning({ id: helpRequestEvents.id });
    await notifyStaff(
      {
        event: "family.cannot_reach",
        permission: PERMISSION,
        data: { workerName: row.workerName, cvCode: row.cvCode, relation: row.relation, countryName: row.countryName ?? undefined },
        link: `${HELP_QUEUE_PATH}/${helpRequestId}`,
        dedupeKey: `family-report:${event!.id}`,
      },
      { tx },
    );
    await audit({
      tx,
      actorUserId: null,
      actorType: "anonymous",
      action: "family_report.created",
      entityType: "help_request",
      entityId: helpRequestId,
      metadata: { cvSubmissionId: row.cvSubmissionId, familyContactId: row.contactId, merged },
    });
    return { reportedAt: now, alreadyReportedAt: null };
  });
}

/** A new family item in the help queue, or the worker's request that is already open (one open request per worker). */
async function openOrJoinHelpRequest(
  tx: DbOrTx,
  r: { contactId: string; cvSubmissionId: string; phone: string; countryCode: string | null; message: string | null; locale: Locale; ipHash: string | null },
): Promise<{ id: string; merged: boolean }> {
  try {
    // A savepoint: a unique violation must not abort the surrounding transaction.
    const id = await tx.transaction(async (sp) => {
      const [created] = await sp
        .insert(helpRequests)
        .values({
          code: await nextCode("HLP", { tx: sp }),
          source: "family",
          kind: "lost_contact",
          cvSubmissionId: r.cvSubmissionId,
          familyContactId: r.contactId,
          requesterUserId: null,
          message: r.message,
          // The worker's number, to call now; the family's own number stays on the contact.
          contactPhone: r.phone,
          countryCode: r.countryCode,
          locale: r.locale,
          ipHash: r.ipHash,
        })
        .returning({ id: helpRequests.id });
      return created!.id;
    });
    return { id, merged: false };
  } catch (error) {
    const e = pgError(error);
    if (e.code !== "23505" || e.constraint !== "help_requests_open_cv_uq") throw error;
    const [open] = await tx
      .select({ id: helpRequests.id })
      .from(helpRequests)
      .where(and(eq(helpRequests.cvSubmissionId, r.cvSubmissionId), ne(helpRequests.status, "resolved")))
      .limit(1);
    if (!open) throw error;
    return { id: open.id, merged: true };
  }
}

// ---------------------------------------------------------------------------
// Retention (daily, also while the switch is off)
// ---------------------------------------------------------------------------

/**
 * Delete contacts `keep_days` after the CV's last travel stage (Visa, Ticket or Departed), and NOT_TRAVELLING_GRACE_DAYS
 * after a CV left the travel stages (stage date = statusChangedAt, else when the CV arrived). Messages go with them;
 * help requests keep no link.
 */
export async function cleanupFamilyContacts(now: Date = new Date()): Promise<number> {
  const keepDays = await familyKeepDays();
  const stageDate = sql`coalesce(${cvSubmissions.statusChangedAt}, ${cvSubmissions.createdAt})`;
  const rows = await db
    .select({ id: workerFamilyContacts.id, cvSubmissionId: workerFamilyContacts.cvSubmissionId, status: cvSubmissions.status, statusChangedAt: cvSubmissions.statusChangedAt, createdAt: cvSubmissions.createdAt })
    .from(workerFamilyContacts)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerFamilyContacts.cvSubmissionId))
    .where(
      or(
        and(inArray(cvSubmissions.status, [...FAMILY_CONTACT_CV_STATUSES]), sql`${stageDate} < ${new Date(now.getTime() - keepDays * DAY_MS)}`),
        and(notInArray(cvSubmissions.status, [...FAMILY_CONTACT_CV_STATUSES]), sql`${stageDate} < ${new Date(now.getTime() - NOT_TRAVELLING_GRACE_DAYS * DAY_MS)}`),
      ),
    )
    .limit(1000);
  let removed = 0;
  for (const r of rows) {
    const verdict = retentionVerdict({ status: r.status, statusChangedAt: r.statusChangedAt, createdAt: r.createdAt, now, keepDays });
    if (verdict === "keep") continue;
    const [gone] = await db.delete(workerFamilyContacts).where(eq(workerFamilyContacts.id, r.id)).returning({ id: workerFamilyContacts.id });
    if (!gone) continue;
    removed += 1;
    await audit({ actorType: "system", action: "family_contact.removed", entityType: "worker_family_contact", entityId: r.id, metadata: { cvSubmissionId: r.cvSubmissionId, by: "retention", reason: "retention", rule: verdict } });
  }
  if (removed) logger.info("family contacts: removed after the retention period", { removed });
  return removed;
}
