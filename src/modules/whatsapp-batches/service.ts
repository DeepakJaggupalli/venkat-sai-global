import "server-only";

import { and, count, eq, inArray, isNotNull, isNull, lt, lte } from "drizzle-orm";

import { loadSiteContact } from "@/components/public/services/contact-data";
import { db, type DbOrTx } from "@/db";
import { whatsappBatches, whatsappBatchRecipients } from "@/db/schema";
import type { WhatsappBatchExcluded, WhatsappBatchValues, WhatsappSkipReason } from "@/db/schema/whatsapp-messages";
import { ActionError } from "@/lib/actions";
import { absoluteUrl } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { audit, logDataAccess } from "@/modules/audit";
import { bookingPassUrl } from "@/modules/bookings/pass";
import { BOOKINGS_PERMISSION } from "@/modules/bookings/schemas";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { issueCvDocumentUploadLink } from "@/modules/operations/cv-submission-documents";
import { whatsappChatHref } from "@/modules/operations/cv-matching";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { assertCan } from "./guard";
import { stopLine } from "./i18n";
import { addOptOut, optOutWriteFor } from "./opt-out-service";
import { scopeBlocks } from "./opt-outs";
import { openedToday, whatsappSettings } from "./queries";
import {
  BATCH_OPEN_DAYS,
  BATCH_PERMISSIONS,
  batchValuesUsed,
  CREATE_BURST,
  defaultStopScope,
  exclusionFor,
  LANGUAGE_LABELS,
  OPEN_PERMISSIONS,
  placeholdersIn,
  renderMessage,
  SOURCE_LABEL_MAX,
  sourceIdOf,
  TEMPLATE_TITLE_MAX,
  type FixedValues,
  type PersonKind,
  type PersonValues,
} from "./rules";
import type { CreateBatchInput, MarkRecipientInput } from "./schemas";
import { loadSource, resolvePeople, type PersonRef } from "./sources";
import { resolveTemplate } from "./templates";

/**
 * Send to many: making a batch, opening chats (the only place a number leaves the server, through the logged open
 * route), marking people sent or skipped, closing, and the daily retention task. Nothing is sent automatically: staff
 * press send in WhatsApp themselves.
 */

const DAY_MS = 86_400_000;

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

function sameOrigin(link: string): boolean {
  try {
    return new URL(link).origin === new URL(absoluteUrl("/")).origin;
  } catch {
    return false;
  }
}

/**
 * Make a batch from the new-batch form. The source is loaded again here and only ticked people who are in it are
 * kept (client keys are never trusted beyond the selection). Exclusions are applied again; the batch keeps a copy of
 * the template text in its language and the shared values it uses. Audited without names or numbers.
 */
export async function createBatch(ctx: StaffContext, input: CreateBatchInput): Promise<{ id: string }> {
  assertCan(ctx, BATCH_PERMISSIONS);
  const limit = await rateLimit(`whatsapp-batch:user:${ctx.user.id}`, CREATE_BURST.limit, CREATE_BURST.windowSeconds);
  if (!limit.allowed) throw new ActionError("You made many batches in the last hour. Try again later.", { code: "rate_limited" });

  const source = await loadSource(ctx, input.from);
  if (!source) throw new ActionError("This list could not be found any more.", { code: "not_found" });

  const template = await resolveTemplate(input.template);
  if (!template || !template.isActive) throw new ActionError("This template is archived or no longer exists. Choose another one.", { fieldErrors: { template: ["Choose another template"] } });
  const body = template.bodies[input.language];
  if (!body) {
    throw new ActionError(`This template has no ${LANGUAGE_LABELS[input.language]} text.`, { fieldErrors: { language: [`Choose a language this template is written in`] } });
  }

  const used = batchValuesUsed(body);
  const fieldErrors: Record<string, string[]> = {};
  const sharedValues: WhatsappBatchValues = {};
  for (const key of used) {
    const value = input.sharedValues[key];
    if (value) sharedValues[key] = value;
    else fieldErrors[key] = ["The message uses this: fill it in"];
  }
  if (sharedValues.link && !sameOrigin(sharedValues.link)) fieldErrors.link = ["Links must point to our own website so workers can trust them"];
  if (Object.keys(fieldErrors).length) throw new ActionError("Please fill in the values the message uses.", { fieldErrors });

  const settings = await whatsappSettings();
  const everyone = await resolvePeople(source.people, { repeatGapDays: settings.repeatGapDays });
  const ticked = new Set(input.people);
  const excluded: WhatsappBatchExcluded = {};
  const recipients: { ref: PersonRef; phoneHash: string }[] = [];
  for (const person of everyone) {
    const reason = exclusionFor(person.flags, { ref: template.ref, purpose: template.purpose });
    if (reason) excluded[reason] = (excluded[reason] ?? 0) + 1;
    else if (ticked.has(person.key) && person.phoneHash) recipients.push({ ref: { kind: person.kind, id: person.id }, phoneHash: person.phoneHash });
  }
  if (!recipients.length) throw new ActionError("Nobody you ticked can get this message (opted out, no number or sent recently).", { fieldErrors: { people: ["Tick at least one person who is not left out"] } });
  if (recipients.length > settings.maxRecipients) {
    throw new ActionError(`At most ${settings.maxRecipients} people in one batch (Settings, Recruitment). Untick some people.`, { fieldErrors: { people: [`At most ${settings.maxRecipients} people`] } });
  }

  return db.transaction(async (tx) => {
    const [batch] = await tx
      .insert(whatsappBatches)
      .values({
        title: input.title,
        templateId: template.templateId,
        builtInKey: template.builtInKey,
        templateTitle: template.title.slice(0, TEMPLATE_TITLE_MAX),
        purpose: template.purpose,
        language: input.language,
        body,
        sharedValues,
        sourceKind: input.from.kind,
        sourceId: sourceIdOf(input.from),
        sourceLabel: source.label.slice(0, SOURCE_LABEL_MAX),
        excluded,
        createdByUserId: ctx.user.id,
      })
      .returning({ id: whatsappBatches.id });
    const id = batch!.id;
    await tx.insert(whatsappBatchRecipients).values(
      recipients.map((r, i) => ({
        batchId: id,
        position: i + 1,
        phoneHash: r.phoneHash,
        cvSubmissionId: r.ref.kind === "cv" ? r.ref.id : null,
        candidateId: r.ref.kind === "profile" ? r.ref.id : null,
        slotBookingId: r.ref.kind === "booking" ? r.ref.id : null,
      })),
    );
    await audit({
      action: "whatsapp_batch.created",
      entityType: "whatsapp_batch",
      entityId: id,
      actorUserId: ctx.user.id,
      metadata: { sourceKind: input.from.kind, sourceId: sourceIdOf(input.from), template: template.ref, language: input.language, recipients: recipients.length, excluded },
      tx,
    });
    return { id };
  });
}

// ---------------------------------------------------------------------------
// The queue
// ---------------------------------------------------------------------------

/**
 * One person of a batch. Booking holders need the bookings permission as well (custom roles may lack it), like the
 * slot source and the queue page.
 */
async function loadRecipient(ctx: StaffContext, batchId: string, recipientId: string, tx: DbOrTx = db) {
  const [row] = await tx
    .select({ r: whatsappBatchRecipients, b: whatsappBatches })
    .from(whatsappBatchRecipients)
    .innerJoin(whatsappBatches, eq(whatsappBatches.id, whatsappBatchRecipients.batchId))
    .where(and(eq(whatsappBatchRecipients.id, recipientId), eq(whatsappBatchRecipients.batchId, batchId)))
    .limit(1);
  if (!row) throw new ActionError("This person could not be found in this batch.", { code: "not_found" });
  if (row.r.slotBookingId) assertCan(ctx, BOOKINGS_PERMISSION);
  return row;
}

/** Whole-batch writes: a batch of booking holders is only for staff with the bookings permission. */
async function assertBatchAllowed(ctx: StaffContext, batchId: string, tx: DbOrTx = db): Promise<void> {
  if (staffCan(ctx, BOOKINGS_PERMISSION)) return;
  const [booking] = await tx
    .select({ id: whatsappBatchRecipients.id })
    .from(whatsappBatchRecipients)
    .where(and(eq(whatsappBatchRecipients.batchId, batchId), isNotNull(whatsappBatchRecipients.slotBookingId)))
    .limit(1);
  if (booking) assertCan(ctx, BOOKINGS_PERMISSION);
}

function refOf(r: typeof whatsappBatchRecipients.$inferSelect): PersonRef {
  if (r.cvSubmissionId) return { kind: "cv", id: r.cvSubmissionId };
  if (r.candidateId) return { kind: "profile", id: r.candidateId };
  return { kind: "booking", id: r.slotBookingId! };
}

const SUBJECT_TYPE: Record<PersonKind, string> = { cv: "cv_submission", profile: "candidate", booking: "slot_booking" };

/** Mark a row skipped by the system while opening (no usable number, opted out since): only while it is still to send. */
async function autoSkip(ctx: StaffContext, recipientId: string, reason: WhatsappSkipReason): Promise<void> {
  await db
    .update(whatsappBatchRecipients)
    .set({ status: "skipped", skipReason: reason, doneAt: new Date(), doneByUserId: ctx.user.id })
    .where(and(eq(whatsappBatchRecipients.id, recipientId), eq(whatsappBatchRecipients.status, "to_send")));
}

/**
 * The wa.me link for one person of a batch (candidates.manage + view + view_contact; booking holders also need the
 * bookings permission). Reads the person's CURRENT number, checks the opt-outs again for it, keeps to the daily cap of
 * first openings, fills the message (a fresh private upload link or the entry pass only when the text uses it),
 * records the first opening and logs the reveal.
 */
export async function openRecipientChat(ctx: StaffContext, batchId: string, recipientId: string, now: Date = new Date()): Promise<string> {
  assertCan(ctx, OPEN_PERMISSIONS);
  const { r, b } = await loadRecipient(ctx, batchId, recipientId);
  if (b.status !== "open") throw new ActionError("This batch is closed.", { code: "invalid_state" });
  if (r.status === "skipped") throw new ActionError("This person was skipped. Undo the skip first.", { code: "invalid_state" });

  const [person] = await resolvePeople([refOf(r)], { repeatGapDays: 0 });
  if (!person) throw new ActionError("This person could not be found.", { code: "not_found" });
  if (!person.e164) {
    await autoSkip(ctx, r.id, "no_whatsapp");
    throw new ActionError("No usable WhatsApp number. The person is now marked as skipped.", { code: "invalid_state" });
  }
  if (scopeBlocks(person.flags.optOut, b.purpose)) {
    await autoSkip(ctx, r.id, "opted_out");
    throw new ActionError("This number asked not to get these WhatsApp messages. The person is now marked as skipped.", { code: "invalid_state" });
  }
  if (!r.openedAt) {
    const today = await openedToday(ctx, now);
    if (today.count >= today.cap) throw new ActionError(`You have opened ${today.count} chats today. Continue tomorrow or ask a colleague.`, { code: "rate_limited" });
  }

  const uses = new Set(placeholdersIn(b.body));
  const on = await enabledFeatures();
  const personValues: PersonValues = { name: person.firstName, trade: person.trade ?? undefined, ref: person.ref ?? undefined };
  if (uses.has("upload_link") && person.kind === "cv") personValues.upload_link = (await issueCvDocumentUploadLink(ctx, person.id)).url;
  if (uses.has("pass_link") && person.kind === "booking" && person.ref && on.has("ops.qr_checkin")) personValues.pass_link = bookingPassUrl(person.ref).url;
  const fixed: FixedValues = {};
  if (uses.has("status_link") && person.kind === "cv" && on.has("site.cv_status")) fixed.status_link = absoluteUrl("/status");
  if (uses.has("office_phone")) fixed.office_phone = (await loadSiteContact()).contact.whatsapp.display;
  const text = renderMessage({ body: b.body, values: b.sharedValues, person: personValues, fixed, stopLine: b.purpose === "job_alert" ? stopLine(b.language) : null });

  await db
    .update(whatsappBatchRecipients)
    .set({ openedAt: now, openedByUserId: ctx.user.id })
    .where(and(eq(whatsappBatchRecipients.id, r.id), isNull(whatsappBatchRecipients.openedAt)));
  await logDataAccess({
    actorUserId: ctx.user.id,
    subjectType: SUBJECT_TYPE[person.kind],
    subjectId: person.id,
    subjectUserId: person.userId,
    dataCategory: "contact",
    accessType: "share",
    reason: `WhatsApp: ${b.templateTitle}`,
    metadata: { batchId: b.id },
  });
  return whatsappChatHref(person.e164, text);
}

async function remainingIn(batchId: string, tx: DbOrTx = db): Promise<number> {
  const [row] = await tx
    .select({ value: count() })
    .from(whatsappBatchRecipients)
    .where(and(eq(whatsappBatchRecipients.batchId, batchId), eq(whatsappBatchRecipients.status, "to_send")));
  return row?.value ?? 0;
}

/**
 * Sent, or skipped with a reason (conditional: a row someone else already marked fails with `conflict`). "Wrong
 * number" puts the number on the opt-out list for everything; "Replied STOP" with the chosen scope (default: all for
 * updates, job alerts for job alerts). Both in the same transaction.
 */
export async function markRecipient(ctx: StaffContext, input: MarkRecipientInput): Promise<{ remaining: number; optOutAdded: boolean }> {
  assertCan(ctx, BATCH_PERMISSIONS);
  return db.transaction(async (tx) => {
    const { r, b } = await loadRecipient(ctx, input.batchId, input.recipientId, tx);
    if (b.status !== "open") throw new ActionError("This batch is closed.", { code: "invalid_state" });
    const [done] = await tx
      .update(whatsappBatchRecipients)
      .set({ status: input.status, skipReason: input.status === "skipped" ? (input.skipReason ?? "other") : null, doneAt: new Date(), doneByUserId: ctx.user.id })
      .where(and(eq(whatsappBatchRecipients.id, r.id), eq(whatsappBatchRecipients.status, "to_send")))
      .returning({ id: whatsappBatchRecipients.id });
    if (!done) throw new ActionError("Someone already marked this person. The list has been refreshed.", { code: "conflict" });

    let optOutAdded = false;
    if (input.status === "skipped" && (input.skipReason === "wrong_number" || input.skipReason === "opted_out")) {
      const wrong = input.skipReason === "wrong_number";
      const scope = wrong ? "all" : (input.optOutScope ?? defaultStopScope(b.purpose));
      const reason = wrong ? "wrong_number" : "replied_stop";
      const [person] = await resolvePeople([refOf(r)], { repeatGapDays: 0 }, tx);
      // The current number when we still have one; otherwise the number the batch was made with.
      const write = (person?.e164 ? optOutWriteFor(person.e164, scope, reason) : null) ?? { phoneHash: r.phoneHash, phoneMasked: "number not on file", scope, reason };
      await addOptOut(ctx.user.id, write, tx);
      optOutAdded = true;
    }
    return { remaining: await remainingIn(b.id, tx), optOutAdded };
  });
}

/** Back to "to send" while the batch is open. An opt-out the skip added stays (remove it on the Opt-outs page). */
export async function undoRecipient(ctx: StaffContext, input: { batchId: string; recipientId: string }): Promise<{ optOutKept: boolean }> {
  assertCan(ctx, BATCH_PERMISSIONS);
  const { r, b } = await loadRecipient(ctx, input.batchId, input.recipientId);
  if (b.status !== "open") throw new ActionError("This batch is closed.", { code: "invalid_state" });
  const [row] = await db
    .update(whatsappBatchRecipients)
    .set({ status: "to_send", skipReason: null, doneAt: null, doneByUserId: null })
    .where(and(eq(whatsappBatchRecipients.id, r.id), inArray(whatsappBatchRecipients.status, ["sent", "skipped"])))
    .returning({ id: whatsappBatchRecipients.id });
  if (!row) throw new ActionError("This person is already waiting to be sent.", { code: "conflict" });
  return { optOutKept: r.skipReason === "wrong_number" || r.skipReason === "opted_out" };
}

/** Every row still to send whose chat was opened becomes sent (after a run of sending). */
export async function markOpenedAsSent(ctx: StaffContext, batchId: string): Promise<{ marked: number }> {
  assertCan(ctx, BATCH_PERMISSIONS);
  return db.transaction(async (tx) => {
    const [b] = await tx.select({ status: whatsappBatches.status }).from(whatsappBatches).where(eq(whatsappBatches.id, batchId)).limit(1);
    if (!b) throw new ActionError("This batch could not be found.", { code: "not_found" });
    await assertBatchAllowed(ctx, batchId, tx);
    if (b.status !== "open") throw new ActionError("This batch is closed.", { code: "invalid_state" });
    const rows = await tx
      .update(whatsappBatchRecipients)
      .set({ status: "sent", doneAt: new Date(), doneByUserId: ctx.user.id })
      .where(and(eq(whatsappBatchRecipients.batchId, batchId), eq(whatsappBatchRecipients.status, "to_send"), isNotNull(whatsappBatchRecipients.openedAt)))
      .returning({ id: whatsappBatchRecipients.id });
    return { marked: rows.length };
  });
}

/** Close a batch (people still to send stay as "not sent"). Audited. */
export async function closeBatch(ctx: StaffContext, batchId: string): Promise<void> {
  assertCan(ctx, BATCH_PERMISSIONS);
  await db.transaction(async (tx) => {
    await assertBatchAllowed(ctx, batchId, tx);
    const [row] = await tx
      .update(whatsappBatches)
      .set({ status: "closed", closedAt: new Date(), closedByUserId: ctx.user.id })
      .where(and(eq(whatsappBatches.id, batchId), eq(whatsappBatches.status, "open")))
      .returning({ id: whatsappBatches.id });
    if (!row) throw new ActionError("This batch is already closed or could not be found.", { code: "conflict" });
    await audit({ action: "whatsapp_batch.closed", entityType: "whatsapp_batch", entityId: row.id, actorUserId: ctx.user.id, metadata: { notSent: await remainingIn(row.id, tx) }, tx });
  });
}

// ---------------------------------------------------------------------------
// Daily task
// ---------------------------------------------------------------------------

const DELETE_CHUNK = 200;

export type WhatsappDailySummary = { closed: number; deleted: number };

/**
 * whatsapp_batches.daily (also while the switch is off: retention must not stop). (1) Closes batches still open
 * BATCH_OPEN_DAYS after they were made. (2) Deletes batches made more than whatsapp_batches.keep_days ago, with their
 * recipients (the contact history), in chunks, with an audit row per batch. Safe to run twice.
 */
export async function runWhatsappBatchesDaily(now: Date = new Date()): Promise<WhatsappDailySummary> {
  const staleBefore = new Date(now.getTime() - BATCH_OPEN_DAYS * DAY_MS);
  const closedRows = await db
    .update(whatsappBatches)
    .set({ status: "closed", closedAt: now, closedByUserId: null })
    .where(and(eq(whatsappBatches.status, "open"), lte(whatsappBatches.createdAt, staleBefore)))
    .returning({ id: whatsappBatches.id });

  const { keepDays } = await whatsappSettings();
  const keepAfter = new Date(now.getTime() - keepDays * DAY_MS);
  let deleted = 0;
  for (;;) {
    const removed = await db.transaction(async (tx) => {
      const old = await tx.select({ id: whatsappBatches.id }).from(whatsappBatches).where(lt(whatsappBatches.createdAt, keepAfter)).limit(DELETE_CHUNK);
      if (!old.length) return 0;
      const ids = old.map((o) => o.id);
      const sizes = await tx
        .select({ batchId: whatsappBatchRecipients.batchId, value: count() })
        .from(whatsappBatchRecipients)
        .where(inArray(whatsappBatchRecipients.batchId, ids))
        .groupBy(whatsappBatchRecipients.batchId);
      const bySize = new Map(sizes.map((s) => [s.batchId, s.value]));
      await tx.delete(whatsappBatches).where(inArray(whatsappBatches.id, ids));
      for (const id of ids) {
        await audit({ action: "whatsapp_batch.removed", entityType: "whatsapp_batch", entityId: id, actorType: "system", metadata: { reason: "retention", recipients: bySize.get(id) ?? 0 }, tx });
      }
      return ids.length;
    });
    deleted += removed;
    if (removed < DELETE_CHUNK) break;
  }
  return { closed: closedRows.length, deleted };
}
