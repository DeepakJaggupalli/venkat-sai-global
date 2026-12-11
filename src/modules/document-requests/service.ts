import "server-only";

import { and, asc, eq, exists, gt, inArray, isNotNull, isNull, lt, lte, or, sql, type SQLWrapper } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { candidateProfiles, cvSubmissions, documentRequestItems, documentRequests, employerShortlistItems, employerShortlists, files, requirementRequests, users } from "@/db/schema";
import type { DocumentRequestItemStatus, DocumentRequestLanguage } from "@/db/schema/document-requests";
import type { CandidateSession } from "@/modules/candidates/types";
import { intlLocale } from "@/components/jobs/labels";
import { ActionError } from "@/lib/actions";
import { nextCode } from "@/lib/codes";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { audit, logDataAccess } from "@/modules/audit";
import { deleteCandidateDocument, saveCandidateDocument } from "@/modules/candidates/documents-service";
import { candidateIsMinorSql } from "@/modules/candidates/minor-sql";
import { FileValidationError, softDeleteFile, storeFile } from "@/modules/files";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { notify, notifyStaff } from "@/modules/notifications";
import { whatsappChatHref } from "@/modules/operations/cv-matching";
import { getSetting } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";
import { whatsappOptedOut } from "@/modules/whatsapp-batches/opt-outs";

import { attachCvSubmissionDocumentFile } from "./attach";
import { itemName, travelT, whatsappText } from "./i18n";
import { canOpenFiles, lastActivitySql, portalRequestAllowed, reminderSettings } from "./queries";
import {
  adminRequestHref,
  BULK_MAX_PEOPLE,
  CANDIDATE_DOCUMENT_TYPE_FOR_KIND,
  canUploadItem,
  clampSetting,
  CREATE_BURST,
  firstNameOf,
  isComplete,
  isLinkUsable,
  itemCounts,
  itemKey,
  KEEP_DAYS,
  LINK_DAYS,
  linkExpiry,
  MAX_ITEMS_TOTAL,
  MAX_LINK_VERSION,
  MAX_REMINDER_COUNT,
  MAX_SENT_COUNT,
  MAX_UPLOADS_PER_ITEM,
  nextWhatsappKind,
  planItemMerge,
  PORTAL_PATH,
  REMINDER_EXPIRY_MARGIN_HOURS,
  reminderDue,
  shouldRecordOpen,
  UPLOAD_BURST,
  UPLOAD_MAX_BYTES,
  type ItemInput,
  type WhatsappKind,
} from "./rules";
import type { AddItemsInput, BulkFromRequirementInput, CreateRequestInput, ReviewInput, Subject } from "./schemas";
import { documentRequestUrl } from "./tokens";

/**
 * Document request writes. Staff need candidates.manage for every write (plus a document permission to accept or ask
 * again, and candidates.view_contact for WhatsApp). The person uploads through the signed link or the People Portal;
 * both end in storeUpload, which re-checks the request, the item and the limits inside one transaction.
 *
 * Errors the person sees carry a worker-documents key as their message (errors.*); the upload routes translate them.
 * Staff errors are plain English.
 */

type RequestRow = typeof documentRequests.$inferSelect;
type ItemRow = typeof documentRequestItems.$inferSelect;

const DAY_MS = 24 * 3600 * 1000;
const TASK_BATCH = 200;
/** A staff "accept" of a profile document holds the item this long (saveCandidateDocument runs its own transaction). */
const ACCEPT_CLAIM_MS = 2 * 60 * 1000;

/**
 * Someone is accepting this upload right now: a waiting item carries reviewedAt only while a profile accept holds it
 * (an upload, a return and a release all clear it). Every writer of the item respects the hold, so the file cannot be
 * replaced or deleted while the profile document that points to it is being saved.
 */
function acceptInProgress(item: Pick<ItemRow, "status" | "reviewedAt">, now: Date): boolean {
  return item.status === "uploaded" && item.reviewedAt !== null && item.reviewedAt.getTime() > now.getTime() - ACCEPT_CLAIM_MS;
}

function forbidden(): never {
  throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

function assertManage(ctx: StaffContext): void {
  if (!staffCan(ctx, ["candidates.view", "candidates.manage"])) forbidden();
}

async function assertOn(): Promise<void> {
  if (!(await featureOn("ops.document_requests"))) throw new ActionError("Document requests are switched off.", { code: "feature_disabled" });
}

export async function linkDays(): Promise<number> {
  return clampSetting(await getSetting("document_requests.link_days").catch(() => null), LINK_DAYS);
}

async function keepDays(): Promise<number> {
  return clampSetting(await getSetting("document_requests.keep_days").catch(() => null), KEEP_DAYS);
}

const subjectOf = (r: Pick<RequestRow, "cvSubmissionId" | "candidateId">): Subject => (r.cvSubmissionId ? { kind: "cv", id: r.cvSubmissionId } : { kind: "candidate", id: r.candidateId! });

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

type Person = { subject: Subject; name: string; phone: string | null; cvCode: string | null; userId: string | null };

/**
 * The CV or profile asked, or an ActionError (unknown, closed profile, minor: CONVENTIONS 15.6). Checked on every staff
 * step that asks the person for more (create, add, accept, ask again, new link, copy, WhatsApp), not only when the
 * request is made: a profile can be closed, or get a date of birth under 18, after it was asked.
 */
async function loadPerson(subject: Subject, tx: DbOrTx = db): Promise<Person> {
  if (subject.kind === "cv") {
    const [cv] = await tx.select({ id: cvSubmissions.id, name: cvSubmissions.name, phone: cvSubmissions.phone, code: cvSubmissions.code }).from(cvSubmissions).where(eq(cvSubmissions.id, subject.id)).limit(1);
    if (!cv) throw new ActionError("This CV could not be found.", { code: "not_found" });
    return { subject, name: cv.name, phone: cv.phone, cvCode: cv.code, userId: null };
  }
  const [p] = await tx
    .select({ id: candidateProfiles.id, deletedAt: candidateProfiles.deletedAt, minor: sql<boolean>`${candidateIsMinorSql}`, userId: users.id, name: users.displayName, phone: users.phone, status: users.status })
    .from(candidateProfiles)
    .innerJoin(users, eq(users.id, candidateProfiles.userId))
    .where(eq(candidateProfiles.id, subject.id))
    .limit(1);
  if (!p) throw new ActionError("This profile could not be found.", { code: "not_found" });
  if (p.deletedAt) throw new ActionError("This profile has been closed.", { code: "profile_closed" });
  if (p.minor) throw new ActionError("This person is under 18. Document requests are only for adults applying for jobs abroad.", { code: "minor" });
  return { subject, name: p.name, phone: p.phone, cvCode: null, userId: p.userId };
}

/*
 * People Portal accounts that see a request: the profile's own account, or for a CV the adult accounts whose VERIFIED
 * phone is the CV's number (the travel-documents rule). Active, not staff, not closed, not a minor. `id` is a value,
 * or the outer request's column when the query is an EXISTS subquery (the daily reminders select only those rows).
 */
const adultAccount = and(eq(users.status, "active"), eq(users.isStaff, false), isNull(candidateProfiles.deletedAt), sql`not ${candidateIsMinorSql}`);

function profileAccounts(candidateId: string | SQLWrapper, tx: DbOrTx = db) {
  return tx
    .select({ id: users.id })
    .from(candidateProfiles)
    .innerJoin(users, eq(users.id, candidateProfiles.userId))
    .where(and(eq(candidateProfiles.id, candidateId), adultAccount));
}

function cvAccounts(cvSubmissionId: string | SQLWrapper, tx: DbOrTx = db) {
  return tx
    .select({ id: users.id })
    .from(cvSubmissions)
    .innerJoin(users, and(eq(users.phone, cvSubmissions.phone), isNotNull(users.phoneVerifiedAt)))
    .innerJoin(candidateProfiles, eq(candidateProfiles.userId, users.id))
    .where(and(eq(cvSubmissions.id, cvSubmissionId), adultAccount));
}

/** The accounts to notify about a request (in-app and email). */
async function accountsFor(subject: Subject, tx: DbOrTx = db): Promise<string[]> {
  const rows = subject.kind === "candidate" ? await profileAccounts(subject.id, tx).limit(1) : await cvAccounts(subject.id, tx).limit(3);
  return rows.map((r) => r.id);
}

async function notifyAccounts(subject: Subject, event: "document_request.created" | "document_request.ask_again" | "document_request.reminder", data: Record<string, unknown>, dedupeKey: string, tx: DbOrTx): Promise<boolean> {
  const ids = await accountsFor(subject, tx);
  if (!ids.length) return false;
  await notify({ event, recipients: ids.map((userId) => ({ userId })), data, link: PORTAL_PATH, dedupeKey }, { tx });
  return true;
}

// ---------------------------------------------------------------------------
// Create and add items
// ---------------------------------------------------------------------------

async function lockOpenRequest(subject: Subject, tx: DbOrTx): Promise<RequestRow | null> {
  const column = subject.kind === "cv" ? documentRequests.cvSubmissionId : documentRequests.candidateId;
  const [row] = await tx
    .select()
    .from(documentRequests)
    .where(and(eq(column, subject.id), eq(documentRequests.status, "open")))
    .for("update")
    .limit(1);
  return row ?? null;
}

/** Close an open request whose time has passed (the daily task may not have run yet), so a new one can be made. */
async function expireIfOverdue(row: RequestRow, now: Date, tx: DbOrTx): Promise<RequestRow | null> {
  if (isLinkUsable(row, now)) return row;
  await tx.update(documentRequests).set({ status: "expired", closedAt: now, closedByUserId: null, updatedAt: now }).where(eq(documentRequests.id, row.id));
  await audit({ action: "document_request.expired", entityType: "document_request", entityId: row.id, actorType: "system", metadata: { code: row.code }, tx });
  return null;
}

async function itemsOf(requestId: string, tx: DbOrTx, lock = false): Promise<ItemRow[]> {
  const q = tx.select().from(documentRequestItems).where(eq(documentRequestItems.requestId, requestId)).orderBy(asc(documentRequestItems.position));
  return lock ? q.for("update") : q;
}

/**
 * Merge items into a request (new ones at the end, "Not needed" ones asked again). Returns how many changed.
 * The partial-unique "kind + title" index is the last guard; planItemMerge already skips duplicates.
 */
async function mergeItems(request: RequestRow, incoming: readonly ItemInput[], now: Date, tx: DbOrTx): Promise<{ added: number; reopened: number }> {
  const existing = await itemsOf(request.id, tx, true);
  const plan = planItemMerge(existing, incoming);
  if (existing.length + plan.add.length > MAX_ITEMS_TOTAL) {
    throw new ActionError(`A request can hold at most ${MAX_ITEMS_TOTAL} documents. Mark some as not needed, or wait until this request is complete.`, { code: "limit" });
  }
  let position = existing.reduce((m, i) => Math.max(m, i.position), 0);
  if (plan.add.length) {
    await tx.insert(documentRequestItems).values(plan.add.map((i) => ({ requestId: request.id, position: ++position, kind: i.kind, title: i.title ?? null })));
  }
  const reopenIds = existing.filter((i) => plan.reopen.includes(itemKey(i))).map((i) => i.id);
  if (reopenIds.length) {
    await tx
      .update(documentRequestItems)
      .set({ status: "needed", reviewedAt: null, reviewedByUserId: null, updatedAt: now })
      .where(and(inArray(documentRequestItems.id, reopenIds), eq(documentRequestItems.status, "not_needed")));
  }
  return { added: plan.add.length, reopened: reopenIds.length };
}

type CreateOne = { subject: Subject; items: readonly ItemInput[]; language: DocumentRequestLanguage; noteToPerson?: string; requirementId?: string | null };
export type CreateResult = { id: string; code: string; merged: boolean; added: number };

async function createOne(ctx: StaffContext, input: CreateOne, days: number, now: Date): Promise<CreateResult> {
  return db.transaction(async (tx) => {
    const person = await loadPerson(input.subject, tx);
    const locked = await lockOpenRequest(input.subject, tx);
    const open = locked ? await expireIfOverdue(locked, now, tx) : null;
    const expiresAt = linkExpiry(now, days);
    const note = input.noteToPerson?.trim() || null;

    if (open) {
      const { added, reopened } = await mergeItems(open, input.items, now, tx);
      await tx
        .update(documentRequests)
        .set({
          expiresAt: expiresAt > open.expiresAt ? expiresAt : open.expiresAt,
          ...(note ? { noteToPerson: note } : {}),
          ...(!open.requirementId && input.requirementId ? { requirementId: input.requirementId } : {}),
          updatedAt: now,
        })
        .where(eq(documentRequests.id, open.id));
      await audit({ action: "document_request.items_added", entityType: "document_request", entityId: open.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { added, reopened }, tx });
      if (added + reopened > 0) {
        const items = itemCounts(await itemsOf(open.id, tx));
        await notifyAccounts(person.subject, "document_request.created", { code: open.code, itemCount: items.toSend }, `document_request.created:${open.id}:${now.toISOString().slice(0, 13)}`, tx);
      }
      return { id: open.id, code: open.code, merged: true, added: added + reopened };
    }

    const code = await nextCode("DRQ", { tx });
    const [row] = await tx
      .insert(documentRequests)
      .values({
        code,
        cvSubmissionId: input.subject.kind === "cv" ? input.subject.id : null,
        candidateId: input.subject.kind === "candidate" ? input.subject.id : null,
        requirementId: input.requirementId ?? null,
        language: input.language,
        noteToPerson: note,
        expiresAt,
        createdByUserId: ctx.user.id,
      })
      .returning();
    const { added } = await mergeItems(row!, input.items, now, tx);
    await audit({
      action: "document_request.created",
      entityType: "document_request",
      entityId: row!.id,
      actorUserId: ctx.user.id,
      actorType: "staff",
      metadata: { code, subjectKind: input.subject.kind, items: added, language: input.language, requirementId: input.requirementId ?? null },
      tx,
    });
    await notifyAccounts(person.subject, "document_request.created", { code, itemCount: added }, `document_request.created:${row!.id}`, tx);
    return { id: row!.id, code, merged: false, added };
  });
}

/** Ask one person (a CV or a profile) for documents. An open request of that person gets the new items instead. */
export async function createDocumentRequest(ctx: StaffContext, input: CreateRequestInput, now: Date = new Date()): Promise<CreateResult> {
  assertManage(ctx);
  await assertOn();
  const burst = await rateLimit(`docreq-create:user:${ctx.user.id}`, CREATE_BURST.limit, CREATE_BURST.windowSeconds);
  if (!burst.allowed) throw new ActionError("You made many requests in a short time. Wait a little and try again.", { code: "rate_limited" });
  if (input.requirementId) await assertRequirement(input.requirementId);
  return createOne(ctx, { subject: { kind: input.subjectKind, id: input.subjectId }, items: input.items, language: input.language, noteToPerson: input.noteToPerson, requirementId: input.requirementId ?? null }, await linkDays(), now);
}

async function assertRequirement(id: string): Promise<{ id: string; code: string }> {
  const [row] = await db.select({ id: requirementRequests.id, code: requirementRequests.code }).from(requirementRequests).where(eq(requirementRequests.id, id)).limit(1);
  if (!row) throw new ActionError("This requirement could not be found.", { code: "not_found" });
  return row;
}

/** People on a requirement's shortlists (one shortlist, or all; the employer's Interview answers, or everyone). */
export async function shortlistPeople(requirementId: string, opts: { shortlistId?: string | null; decision: "interview" | "all" }): Promise<Subject[]> {
  const rows = await db
    .selectDistinct({ cvSubmissionId: employerShortlistItems.cvSubmissionId, candidateId: employerShortlistItems.candidateId })
    .from(employerShortlistItems)
    .innerJoin(employerShortlists, eq(employerShortlists.id, employerShortlistItems.shortlistId))
    .where(
      and(
        eq(employerShortlists.requirementId, requirementId),
        opts.shortlistId ? eq(employerShortlists.id, opts.shortlistId) : undefined,
        opts.decision === "interview" ? eq(employerShortlistItems.decision, "interview") : undefined,
      ),
    )
    .limit(BULK_MAX_PEOPLE * 4);
  const seen = new Set<string>();
  const people: Subject[] = [];
  for (const r of rows) {
    const subject: Subject | null = r.cvSubmissionId ? { kind: "cv", id: r.cvSubmissionId } : r.candidateId ? { kind: "candidate", id: r.candidateId } : null;
    if (!subject || seen.has(`${subject.kind}:${subject.id}`)) continue;
    seen.add(`${subject.kind}:${subject.id}`);
    people.push(subject);
  }
  return people;
}

export type BulkResult = { created: number; merged: number; skippedMinor: number; skippedNoPerson: number };

/**
 * Ask the people on a requirement's employer shortlists (default: those the employer chose for interview), at most
 * BULK_MAX_PEOPLE. Each person gets their own request (or the items join their open one), tagged with the requirement
 * so the list filtered by it is the WhatsApp send queue.
 */
export async function createFromRequirement(ctx: StaffContext, input: BulkFromRequirementInput, now: Date = new Date()): Promise<BulkResult> {
  if (!staffCan(ctx, ["requirements.view", "candidates.view", "candidates.manage"])) forbidden();
  await assertOn();
  if (!(await featureOn("ops.employer_shortlists"))) throw new ActionError("Employer shortlists are switched off, so there is nobody to ask.", { code: "feature_disabled" });
  await assertRequirement(input.requirementId);
  const burst = await rateLimit(`docreq-create:user:${ctx.user.id}`, CREATE_BURST.limit, CREATE_BURST.windowSeconds);
  if (!burst.allowed) throw new ActionError("You made many requests in a short time. Wait a little and try again.", { code: "rate_limited" });
  const people = await shortlistPeople(input.requirementId, { shortlistId: input.shortlistId, decision: input.decision });
  if (!people.length) throw new ActionError(input.decision === "interview" ? "Nobody on these shortlists was chosen for interview yet." : "Nobody is on these shortlists yet.", { code: "empty" });
  if (people.length > BULK_MAX_PEOPLE) throw new ActionError(`More than ${BULK_MAX_PEOPLE} people match. Choose one shortlist, or only the people chosen for interview.`, { code: "limit" });
  const days = await linkDays();
  const result: BulkResult = { created: 0, merged: 0, skippedMinor: 0, skippedNoPerson: 0 };
  for (const subject of people) {
    try {
      const one = await createOne(ctx, { subject, items: input.items, language: input.language, noteToPerson: input.noteToPerson, requirementId: input.requirementId }, days, now);
      if (one.merged) result.merged += 1;
      else result.created += 1;
    } catch (error) {
      if (!(error instanceof ActionError)) throw error;
      if (error.code === "minor") result.skippedMinor += 1;
      else if (error.code === "not_found" || error.code === "profile_closed" || error.code === "limit") result.skippedNoPerson += 1;
      else throw error;
    }
  }
  await audit({ action: "document_request.bulk_created", entityType: "requirement_request", entityId: input.requirementId, actorUserId: ctx.user.id, actorType: "staff", metadata: { ...result, decision: input.decision } });
  return result;
}

/** Load a request for a staff write, locked. */
async function lockRequest(id: string, tx: DbOrTx): Promise<RequestRow> {
  const [row] = await tx.select().from(documentRequests).where(eq(documentRequests.id, id)).for("update").limit(1);
  if (!row) throw new ActionError("This document request could not be found.", { code: "not_found" });
  return row;
}

/** Add documents to an open request (the link time starts again). */
export async function addItems(ctx: StaffContext, input: AddItemsInput, now: Date = new Date()): Promise<{ id: string; added: number }> {
  assertManage(ctx);
  await assertOn();
  const days = await linkDays();
  return db.transaction(async (tx) => {
    const row = await lockRequest(input.id, tx);
    if (!isLinkUsable(row, now)) throw new ActionError("This request is closed. Make a new link first, or ask again from the CV or profile page.", { code: "invalid_state" });
    await loadPerson(subjectOf(row), tx);
    const { added, reopened } = await mergeItems(row, input.items, now, tx);
    const expiresAt = linkExpiry(now, days);
    await tx
      .update(documentRequests)
      .set({ expiresAt: expiresAt > row.expiresAt ? expiresAt : row.expiresAt, updatedAt: now })
      .where(eq(documentRequests.id, row.id));
    await audit({ action: "document_request.items_added", entityType: "document_request", entityId: row.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { added, reopened }, tx });
    if (added + reopened > 0) {
      const counts = itemCounts(await itemsOf(row.id, tx));
      await notifyAccounts(subjectOf(row), "document_request.created", { code: row.code, itemCount: counts.toSend }, `document_request.created:${row.id}:${now.toISOString().slice(0, 13)}`, tx);
    }
    return { id: row.id, added: added + reopened };
  });
}

// ---------------------------------------------------------------------------
// Uploads (signed link and People Portal)
// ---------------------------------------------------------------------------

export type RequestUpload = { data: Uint8Array; name: string; type: string | null };
type Via = "link" | "portal";

async function limitOrFail(key: string, limit: number, windowSeconds: number): Promise<void> {
  const r = await rateLimit(key, limit, windowSeconds);
  if (!r.allowed) throw new ActionError("errors.rateLimited", { code: "rate_limited" });
}

/** Staff alert: the request's creator while they are active staff, else everyone with candidates.manage. Hourly. */
async function alertStaff(row: RequestRow, now: Date, tx: DbOrTx): Promise<void> {
  const [waiting] = await tx
    .select({ value: sql<number>`count(*)::int` })
    .from(documentRequestItems)
    .where(and(eq(documentRequestItems.requestId, row.id), eq(documentRequestItems.status, "uploaded")));
  const data = { code: row.code, itemsWaiting: waiting?.value ?? 1 };
  const dedupeKey = `document_request.uploaded:${row.id}:${now.toISOString().slice(0, 13)}`;
  const link = adminRequestHref(row.id);
  const creator = row.createdByUserId
    ? (await tx.select({ id: users.id }).from(users).where(and(eq(users.id, row.createdByUserId), eq(users.isStaff, true), eq(users.status, "active"))).limit(1))[0]
    : undefined;
  if (creator) await notify({ event: "document_request.uploaded", recipients: [{ userId: creator.id }], data, link, dedupeKey }, { tx });
  else await notifyStaff({ event: "document_request.uploaded", permission: "candidates.manage", data, link, dedupeKey }, { tx });
}

async function storeUpload(input: { requestId: string; version: number | null; itemId: string; upload: RequestUpload | null; via: Via; actorUserId: string | null }, now: Date): Promise<{ itemId: string }> {
  const upload = input.upload;
  if (!upload || upload.data.byteLength === 0) throw new ActionError("errors.noFile", { code: "invalid", fieldErrors: { file: ["errors.noFile"] } });
  if (upload.data.byteLength > UPLOAD_MAX_BYTES) throw new ActionError("errors.tooLarge", { code: "too_large", fieldErrors: { file: ["errors.tooLarge"] } });
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx.select().from(documentRequests).where(eq(documentRequests.id, input.requestId)).for("update").limit(1);
      if (!row || !isLinkUsable(row, now) || (input.version !== null && row.linkVersion !== input.version)) throw new ActionError("errors.linkExpired", { code: "link_expired" });
      const [item] = await tx
        .select()
        .from(documentRequestItems)
        .where(and(eq(documentRequestItems.id, input.itemId), eq(documentRequestItems.requestId, row.id)))
        .for("update")
        .limit(1);
      if (!item) throw new ActionError("errors.unknownItem", { code: "not_found" });
      if (item.status === "accepted") throw new ActionError("errors.alreadyAccepted", { code: "invalid_state" });
      if (!canUploadItem(item.status)) throw new ActionError("errors.notNeeded", { code: "invalid_state" });
      if (acceptInProgress(item, now)) throw new ActionError("errors.checking", { code: "conflict" });
      if (item.uploadCount >= MAX_UPLOADS_PER_ITEM) throw new ActionError("errors.tooMany", { code: "limit" });

      const subject = subjectOf(row);
      let ownerUserId: string | null = null;
      let reference = row.code;
      if (subject.kind === "candidate") {
        const [p] = await tx
          .select({ userId: candidateProfiles.userId, deletedAt: candidateProfiles.deletedAt, minor: sql<boolean>`${candidateIsMinorSql}` })
          .from(candidateProfiles)
          .where(eq(candidateProfiles.id, subject.id))
          .limit(1);
        // A closed profile, or one found to be under 18 after it was asked (CONVENTIONS 15.6), sends nothing more.
        if (!p || p.deletedAt || p.minor) throw new ActionError("errors.linkExpired", { code: "link_expired" });
        ownerUserId = p.userId;
      } else {
        const [cv] = await tx.select({ code: cvSubmissions.code }).from(cvSubmissions).where(eq(cvSubmissions.id, subject.id)).limit(1);
        reference = cv?.code ?? row.code;
      }
      const file = await storeFile({
        data: upload.data,
        originalName: upload.name || item.kind,
        declaredMimeType: upload.type,
        purpose: subject.kind === "cv" ? "cv_submission_document" : "candidate_document",
        ownerUserId,
        visibility: "private",
        metadata: { source: "document_request", via: input.via, reference, kind: item.kind },
        tx,
      });
      // A new upload replaces one that was never reviewed; returned (ask again) files are already deleted.
      if (item.status === "uploaded" && item.fileId && item.fileId !== file.id) {
        await softDeleteFile(item.fileId, { actorUserId: input.actorUserId, reason: "Replaced by a newer upload", tx });
      }
      await tx
        .update(documentRequestItems)
        .set({ status: "uploaded", fileId: file.id, uploadedAt: now, uploadCount: item.uploadCount + 1, askAgainReason: null, reviewedAt: null, reviewedByUserId: null, updatedAt: now })
        .where(eq(documentRequestItems.id, item.id));
      await tx.update(documentRequests).set({ lastUploadAt: now, updatedAt: now }).where(eq(documentRequests.id, row.id));
      await audit({
        action: "document_request.uploaded",
        entityType: "document_request",
        entityId: row.id,
        actorUserId: input.actorUserId,
        actorType: input.actorUserId ? "user" : "anonymous",
        metadata: { itemId: item.id, fileId: file.id, via: input.via, scanStatus: file.scanStatus },
        tx,
      });
      await alertStaff(row, now, tx);
      return { itemId: item.id };
    });
  } catch (error) {
    if (error instanceof FileValidationError) {
      const key = error.code === "too_large" ? "errors.tooLarge" : "errors.fileInvalid";
      throw new ActionError(key, { code: "invalid", fieldErrors: { file: [key] } });
    }
    throw error;
  }
}

/** One file from the person's signed link (no account). Rate limited per request and per network. */
export async function uploadFromLink(
  input: { claims: { requestId: string; version: number } | null; itemId: string; upload: RequestUpload | null; ipHash: string | null },
  now: Date = new Date(),
): Promise<{ itemId: string }> {
  if (!input.claims) throw new ActionError("errors.linkExpired", { code: "link_expired" });
  await limitOrFail(`docreq:req:${input.claims.requestId}`, UPLOAD_BURST.perRequest, UPLOAD_BURST.windowSeconds);
  if (input.ipHash) await limitOrFail(`docreq:ip:${input.ipHash}`, UPLOAD_BURST.perIp, UPLOAD_BURST.windowSeconds);
  return storeUpload({ requestId: input.claims.requestId, version: input.claims.version, itemId: input.itemId, upload: input.upload, via: "link", actorUserId: null }, now);
}

/** One file from the People Portal. The request is re-checked against the session (profile or verified-phone CV). */
export async function uploadFromPortal(session: CandidateSession, input: { requestId: string; itemId: string; upload: RequestUpload | null }, now: Date = new Date()): Promise<{ itemId: string }> {
  if (!(await portalRequestAllowed(session, input.requestId))) throw new ActionError("errors.linkExpired", { code: "link_expired" });
  await limitOrFail(`docreq:req:${input.requestId}`, UPLOAD_BURST.perRequest, UPLOAD_BURST.windowSeconds);
  await limitOrFail(`docreq:user:${session.user.id}`, UPLOAD_BURST.perIp, UPLOAD_BURST.windowSeconds);
  return storeUpload({ requestId: input.requestId, version: null, itemId: input.itemId, upload: input.upload, via: "portal", actorUserId: session.user.id }, now);
}

/** The person opened their page: lastOpenedAt, written at most once an hour. Never fails the page. */
export async function recordOpened(requestId: string, lastOpenedAt: Date | null, now: Date = new Date()): Promise<void> {
  if (!shouldRecordOpen(lastOpenedAt, now)) return;
  await db
    .update(documentRequests)
    .set({ lastOpenedAt: now })
    .where(eq(documentRequests.id, requestId))
    .catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

const blockedScan = (status: string) => status === "infected" || status === "pending" || status === "error";

async function completeIfDone(row: RequestRow, actorUserId: string, now: Date, tx: DbOrTx): Promise<boolean> {
  if (row.status !== "open") return false;
  const items = await itemsOf(row.id, tx);
  if (!isComplete(items)) return false;
  await tx.update(documentRequests).set({ status: "completed", closedAt: now, closedByUserId: actorUserId, updatedAt: now }).where(and(eq(documentRequests.id, row.id), eq(documentRequests.status, "open")));
  await audit({ action: "document_request.completed", entityType: "document_request", entityId: row.id, actorUserId, actorType: "staff", metadata: { code: row.code }, tx });
  return true;
}

export type ReviewResult = { requestId: string; status: DocumentRequestItemStatus; completed: boolean };

/**
 * Accept / Ask again / Not needed for one item (candidates.manage; accept and ask again also need permission to open
 * the file). Accepting attaches the file to the CV (cv_submission_documents) or the profile (candidate_documents,
 * not shareable with employers, unverified). It needs a passed malware scan.
 */
export async function reviewItem(ctx: StaffContext, input: ReviewInput, now: Date = new Date()): Promise<ReviewResult> {
  assertManage(ctx);
  await assertOn();
  const [found] = await db
    .select({ item: documentRequestItems, request: documentRequests })
    .from(documentRequestItems)
    .innerJoin(documentRequests, eq(documentRequests.id, documentRequestItems.requestId))
    .where(eq(documentRequestItems.id, input.itemId))
    .limit(1);
  if (!found) throw new ActionError("This document could not be found.", { code: "not_found" });
  const subject = subjectOf(found.request);
  if (input.decision !== "not_needed") {
    if (!canOpenFiles(ctx, subject.kind)) throw new ActionError("You need permission to open documents to accept or return them.", { code: "forbidden" });
    // Accepting keeps the file and asking again asks for more: only while the person may still be asked. "Not needed"
    // stays possible, so uploads of a person who can no longer be asked can be dropped.
    await loadPerson(subject);
  }
  if (input.decision === "accept" && subject.kind === "candidate") return acceptProfileItem(ctx, found.item.id, now);

  return db.transaction(async (tx) => {
    const row = await lockRequest(found.request.id, tx);
    const [item] = await tx.select().from(documentRequestItems).where(eq(documentRequestItems.id, input.itemId)).for("update").limit(1);
    if (!item) throw new ActionError("This document could not be found.", { code: "not_found" });
    if (acceptInProgress(item, now)) throw new ActionError("Someone is accepting this document right now. Reload the page in a moment.", { code: "conflict" });

    if (input.decision === "accept") {
      const file = await uploadedFile(item, tx);
      const docId = await attachCvSubmissionDocumentFile(tx, { submissionId: subject.id, kind: item.kind, fileId: file.id, actorUserId: ctx.user.id, via: "document_request" });
      await tx
        .update(documentRequestItems)
        .set({ status: "accepted", cvSubmissionDocumentId: docId, reviewedAt: now, reviewedByUserId: ctx.user.id, updatedAt: now })
        .where(eq(documentRequestItems.id, item.id));
      await audit({ action: "document_request.item_accepted", entityType: "document_request", entityId: row.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { itemId: item.id, cvSubmissionDocumentId: docId }, tx });
      return { requestId: row.id, status: "accepted", completed: await completeIfDone(row, ctx.user.id, now, tx) };
    }

    if (input.decision === "ask_again") {
      if (item.status !== "uploaded" || !item.fileId) throw new ActionError("Only a document waiting for review can be returned.", { code: "invalid_state" });
      if (!isLinkUsable(row, now)) throw new ActionError("The link of this request does not work any more. Make a new link first, so the person can send it again.", { code: "invalid_state" });
      await softDeleteFile(item.fileId, { actorUserId: ctx.user.id, reason: "Returned to the person (ask again)", tx });
      await tx
        .update(documentRequestItems)
        .set({ status: "ask_again", fileId: null, askAgainReason: input.reason!, reviewedAt: now, reviewedByUserId: ctx.user.id, updatedAt: now })
        .where(eq(documentRequestItems.id, item.id));
      await audit({ action: "document_request.item_ask_again", entityType: "document_request", entityId: row.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { itemId: item.id, reasonLength: input.reason!.length }, tx });
      await notifyAccounts(subject, "document_request.ask_again", { code: row.code }, `document_request.ask_again:${row.id}:${now.toISOString().slice(0, 13)}`, tx);
      return { requestId: row.id, status: "ask_again", completed: false };
    }

    if (item.status === "accepted" || item.status === "not_needed") throw new ActionError(item.status === "accepted" ? "This document is already accepted." : "This document is already marked as not needed.", { code: "invalid_state" });
    if (item.fileId) await softDeleteFile(item.fileId, { actorUserId: ctx.user.id, reason: "Document no longer needed", tx });
    await tx
      .update(documentRequestItems)
      .set({ status: "not_needed", fileId: null, askAgainReason: null, reviewedAt: now, reviewedByUserId: ctx.user.id, updatedAt: now })
      .where(eq(documentRequestItems.id, item.id));
    await audit({ action: "document_request.item_not_needed", entityType: "document_request", entityId: row.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { itemId: item.id }, tx });
    return { requestId: row.id, status: "not_needed", completed: await completeIfDone(row, ctx.user.id, now, tx) };
  });
}

/** The item's waiting upload, if it can be accepted (present, not deleted, scan passed). */
async function uploadedFile(item: ItemRow, tx: DbOrTx): Promise<{ id: string }> {
  if (item.status !== "uploaded" || !item.fileId) throw new ActionError("Only a document waiting for review can be accepted.", { code: "invalid_state" });
  const [file] = await tx.select({ id: files.id, scanStatus: files.scanStatus, deletedAt: files.deletedAt }).from(files).where(eq(files.id, item.fileId)).limit(1);
  if (!file || file.deletedAt) throw new ActionError("The uploaded file is no longer available. Ask the person to send it again.", { code: "invalid_state" });
  if (blockedScan(file.scanStatus)) throw new ActionError("This file is waiting for the security check, or did not pass it. It cannot be accepted yet.", { code: "scan_blocked" });
  return { id: file.id };
}

/**
 * Accept a profile item. saveCandidateDocument (limits, grants, audit, derived profile data) runs in its own
 * transaction, so the item is claimed first (reviewedAt) and finished after; a failed save releases the claim.
 */
async function acceptProfileItem(ctx: StaffContext, itemId: string, now: Date): Promise<ReviewResult> {
  const claimed = await db.transaction(async (tx) => {
    const [item] = await tx.select().from(documentRequestItems).where(eq(documentRequestItems.id, itemId)).for("update").limit(1);
    if (!item) throw new ActionError("This document could not be found.", { code: "not_found" });
    const file = await uploadedFile(item, tx);
    if (acceptInProgress(item, now)) throw new ActionError("Someone is accepting this document right now. Reload the page in a moment.", { code: "conflict" });
    const [request] = await tx.select().from(documentRequests).where(eq(documentRequests.id, item.requestId)).limit(1);
    await tx.update(documentRequestItems).set({ reviewedAt: now, reviewedByUserId: ctx.user.id }).where(eq(documentRequestItems.id, item.id));
    return { item, fileId: file.id, request: request! };
  });
  const release = () =>
    db
      .update(documentRequestItems)
      .set({ reviewedAt: null, reviewedByUserId: null })
      .where(and(eq(documentRequestItems.id, itemId), eq(documentRequestItems.status, "uploaded")));
  let documentId: string;
  try {
    const doc = await saveCandidateDocument(
      { kind: "staff", staff: ctx, candidateId: claimed.request.candidateId! },
      {
        documentType: CANDIDATE_DOCUMENT_TYPE_FOR_KIND[claimed.item.kind],
        title: claimed.item.title ?? undefined,
        fileId: claimed.fileId,
        clearDocumentNumber: false,
        isShareableWithEmployers: false,
      },
    );
    documentId = doc.id;
  } catch (error) {
    await release();
    throw error;
  }
  const result = await db.transaction(async (tx): Promise<ReviewResult | null> => {
    const [row] = await tx.select().from(documentRequests).where(eq(documentRequests.id, claimed.request.id)).for("update").limit(1);
    if (!row) return null;
    const [done] = await tx
      .update(documentRequestItems)
      .set({ status: "accepted", candidateDocumentId: documentId, reviewedAt: now, reviewedByUserId: ctx.user.id, updatedAt: now })
      .where(and(eq(documentRequestItems.id, itemId), eq(documentRequestItems.status, "uploaded"), eq(documentRequestItems.fileId, claimed.fileId)))
      .returning({ id: documentRequestItems.id });
    if (!done) return null;
    await audit({ action: "document_request.item_accepted", entityType: "document_request", entityId: row.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { itemId, candidateDocumentId: documentId }, tx });
    return { requestId: row.id, status: "accepted", completed: await completeIfDone(row, ctx.user.id, now, tx) };
  });
  if (result) return result;
  // The item changed after the hold ran out (or the request was deleted): the profile must not keep a document for a
  // file that was replaced or returned, so take it off again before reporting the conflict.
  await deleteCandidateDocument({ kind: "staff", staff: ctx, candidateId: claimed.request.candidateId! }, documentId).catch((error: unknown) =>
    logger.warn("Document request: could not remove a profile document after a conflict", { errorName: error instanceof Error ? error.name : typeof error }),
  );
  throw new ActionError("This document changed while it was being accepted. Reload the page.", { code: "conflict" });
}

// ---------------------------------------------------------------------------
// The link
// ---------------------------------------------------------------------------

/** Stop the link at once (the request closes as stopped; uploads stay reviewable). */
export async function stopLink(ctx: StaffContext, id: string, now: Date = new Date()): Promise<{ id: string }> {
  assertManage(ctx);
  await assertOn();
  return db.transaction(async (tx) => {
    const row = await lockRequest(id, tx);
    if (row.status !== "open") throw new ActionError("This link is already closed.", { code: "invalid_state" });
    await tx.update(documentRequests).set({ status: "stopped", closedAt: now, closedByUserId: ctx.user.id, updatedAt: now }).where(eq(documentRequests.id, row.id));
    await audit({ action: "document_request.link_stopped", entityType: "document_request", entityId: row.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: row.code }, tx });
    return { id: row.id };
  });
}

/**
 * A new link: every earlier link stops (linkVersion + 1) and the time starts again. Reopens an expired or stopped
 * request while something is still to send, unless the person has another open request.
 */
export async function issueNewLink(ctx: StaffContext, id: string, now: Date = new Date()): Promise<{ id: string }> {
  assertManage(ctx);
  await assertOn();
  const days = await linkDays();
  return db.transaction(async (tx) => {
    const row = await lockRequest(id, tx);
    if (row.status === "completed") throw new ActionError("This request is complete. Ask for more documents from the CV or profile page.", { code: "invalid_state" });
    if (row.linkVersion >= MAX_LINK_VERSION) throw new ActionError("This request has had too many links. Ask again from the CV or profile page.", { code: "limit" });
    await loadPerson(subjectOf(row), tx);
    if (row.status !== "open") {
      const counts = itemCounts(await itemsOf(row.id, tx));
      if (!counts.toSend) throw new ActionError("Nothing is left for the person to send.", { code: "invalid_state" });
      const other = await lockOpenRequest(subjectOf(row), tx);
      if (other) throw new ActionError(`This person already has an open request (${other.code}). Use that one.`, { code: "conflict" });
    }
    await tx
      .update(documentRequests)
      .set({ status: "open", closedAt: null, closedByUserId: null, linkVersion: row.linkVersion + 1, expiresAt: linkExpiry(now, days), updatedAt: now })
      .where(eq(documentRequests.id, row.id));
    await audit({ action: "document_request.link_renewed", entityType: "document_request", entityId: row.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: row.code, reopened: row.status !== "open" }, tx });
    return { id: row.id };
  });
}

/** The current link, for staff to paste into a chat or an email (audited without the link). */
export async function copyLink(ctx: StaffContext, id: string, now: Date = new Date()): Promise<{ url: string; expiresAt: string }> {
  assertManage(ctx);
  await assertOn();
  const [row] = await db.select().from(documentRequests).where(eq(documentRequests.id, id)).limit(1);
  if (!row) throw new ActionError("This document request could not be found.", { code: "not_found" });
  if (!isLinkUsable(row, now)) throw new ActionError("This link does not work any more. Make a new link first.", { code: "invalid_state" });
  await loadPerson(subjectOf(row));
  await audit({ action: "document_request.link_copied", entityType: "document_request", entityId: row.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: row.code } });
  return { url: documentRequestUrl(row.id, row.linkVersion, now), expiresAt: row.expiresAt.toISOString() };
}

// ---------------------------------------------------------------------------
// WhatsApp (click to chat, opened by staff)
// ---------------------------------------------------------------------------

/**
 * Reveal the person's number (logged), refuse opted-out numbers, record the send and return the wa.me link with the
 * text in the request's language. First send, "send again" after a return, or a reminder (counted as one).
 */
export async function whatsappHref(ctx: StaffContext, id: string, now: Date = new Date()): Promise<string> {
  if (!staffCan(ctx, ["candidates.view", "candidates.manage", "candidates.view_contact"])) forbidden();
  await assertOn();
  const [row] = await db.select().from(documentRequests).where(eq(documentRequests.id, id)).limit(1);
  if (!row) throw new ActionError("This document request could not be found.", { code: "not_found" });
  if (!isLinkUsable(row, now)) throw new ActionError("This link does not work any more. Make a new link first.", { code: "invalid_state" });
  const subject = subjectOf(row);
  const person = await loadPerson(subject);
  if (!person.phone) throw new ActionError("This person has no mobile number we can use.", { code: "not_found" });
  if (await whatsappOptedOut(person.phone, "update")) throw new ActionError("This number asked not to get WhatsApp messages. Call them or ask in person.", { code: "opted_out" });
  const items = await itemsOf(row.id, db);
  const kind: WhatsappKind = nextWhatsappKind(row, items);
  const wanted = items.filter((i) => (kind === "again" ? i.status === "ask_again" : i.status === "needed" || i.status === "ask_again"));
  if (!wanted.length) throw new ActionError("Nothing is waiting for the person to send.", { code: "invalid_state" });

  await logDataAccess({
    actorUserId: ctx.user.id,
    subjectType: subject.kind === "cv" ? "cv_submission" : "candidate",
    subjectId: subject.id,
    subjectUserId: person.userId,
    dataCategory: "contact",
    accessType: "share",
    reason: "Document request: WhatsApp",
    metadata: { code: row.code, kind },
  });
  const counts =
    kind === "reminder"
      ? { reminderCount: Math.min(row.reminderCount + 1, MAX_REMINDER_COUNT), lastReminderAt: now }
      : { sentCount: Math.min(row.sentCount + 1, MAX_SENT_COUNT), firstSentAt: row.firstSentAt ?? now, lastSentAt: now, lastSentByUserId: ctx.user.id };
  await db.update(documentRequests).set({ ...counts, updatedAt: now }).where(eq(documentRequests.id, row.id));
  await audit({ action: "document_request.sent", entityType: "document_request", entityId: row.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { kind, via: "whatsapp" } });

  const tTravel = travelT(row.language);
  const text = whatsappText(kind, row.language, {
    name: firstNameOf(person.name),
    code: row.code,
    items: wanted.map((i) => itemName(tTravel, i)).join(", "),
    date: formatDate(row.expiresAt, { timeZone: env().DEFAULT_TIMEZONE, locale: intlLocale(row.language) }),
    link: documentRequestUrl(row.id, row.linkVersion, now),
  });
  return whatsappChatHref(person.phone, text);
}

// ---------------------------------------------------------------------------
// Daily task
// ---------------------------------------------------------------------------

/** Open requests past their time become expired (uploads stay reviewable). Runs while switched off too. */
async function expireOverdue(now: Date): Promise<number> {
  const rows = await db
    .update(documentRequests)
    .set({ status: "expired", closedAt: now, closedByUserId: null, updatedAt: now })
    .where(
      inArray(
        documentRequests.id,
        db
          .select({ id: documentRequests.id })
          .from(documentRequests)
          .where(and(eq(documentRequests.status, "open"), lte(documentRequests.expiresAt, now)))
          .limit(TASK_BATCH * 5),
      ),
    )
    .returning({ id: documentRequests.id, code: documentRequests.code });
  for (const r of rows) await audit({ action: "document_request.expired", entityType: "document_request", entityId: r.id, actorType: "system", metadata: { code: r.code } });
  return rows.length;
}

/** Open requests of a profile that was closed or found to be under 18 stop (CONVENTIONS 15.6). Runs while switched off too. */
async function stopUnaskable(now: Date): Promise<number> {
  const rows = await db
    .update(documentRequests)
    .set({ status: "stopped", closedAt: now, closedByUserId: null, updatedAt: now })
    .where(
      and(
        eq(documentRequests.status, "open"),
        exists(
          db
            .select({ one: sql`1` })
            .from(candidateProfiles)
            .where(and(eq(candidateProfiles.id, documentRequests.candidateId), or(isNotNull(candidateProfiles.deletedAt), candidateIsMinorSql))),
        ),
      ),
    )
    .returning({ id: documentRequests.id, code: documentRequests.code });
  for (const r of rows) await audit({ action: "document_request.link_stopped", entityType: "document_request", entityId: r.id, actorType: "system", metadata: { code: r.code, reason: "person_cannot_be_asked" } });
  return rows.length;
}

/**
 * In-app and email reminders to People Portal accounts (people without one are under "Reminder due" for staff). Only
 * rows that can get a reminder are read, so requests without an account (most website CVs) never fill the batch.
 */
async function remindAccounts(now: Date): Promise<number> {
  const settings = await reminderSettings();
  if (settings.maxReminders <= 0) return 0;
  const quietSince = new Date(now.getTime() - settings.reminderDays * DAY_MS);
  const candidates = await db
    .select()
    .from(documentRequests)
    .where(
      and(
        eq(documentRequests.status, "open"),
        gt(documentRequests.expiresAt, new Date(now.getTime() + REMINDER_EXPIRY_MARGIN_HOURS * 3600 * 1000)),
        lt(documentRequests.reminderCount, settings.maxReminders),
        sql`${lastActivitySql} <= ${quietSince}`,
        sql`exists (select 1 from document_request_items dri where dri.request_id = ${documentRequests.id} and dri.status in ('needed', 'ask_again'))`,
        or(exists(profileAccounts(documentRequests.candidateId)), exists(cvAccounts(documentRequests.cvSubmissionId))),
      ),
    )
    .orderBy(asc(documentRequests.expiresAt))
    .limit(TASK_BATCH);
  let sent = 0;
  for (const row of candidates) {
    await db.transaction(async (tx) => {
      const locked = await lockRequest(row.id, tx);
      const items = await itemsOf(row.id, tx);
      if (!reminderDue(locked, items, settings, now)) return;
      const counts = itemCounts(items);
      const day = now.toISOString().slice(0, 10);
      if (!(await notifyAccounts(subjectOf(locked), "document_request.reminder", { code: locked.code, itemsNeeded: counts.toSend }, `document_request.reminder:${locked.id}:${day}`, tx))) return;
      await tx
        .update(documentRequests)
        .set({ reminderCount: Math.min(locked.reminderCount + 1, MAX_REMINDER_COUNT), lastReminderAt: now, updatedAt: now })
        .where(eq(documentRequests.id, locked.id));
      await audit({ action: "document_request.sent", entityType: "document_request", entityId: locked.id, actorType: "system", metadata: { kind: "reminder", via: "notification" }, tx });
      sent += 1;
    });
  }
  return sent;
}

/** Closed requests older than keep_days are deleted with their never-accepted uploads. Runs while switched off too. */
async function removeOld(now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - (await keepDays()) * DAY_MS);
  let removed = 0;
  for (let round = 0; round < 5; round += 1) {
    const rows = await db
      .select({ id: documentRequests.id, code: documentRequests.code })
      .from(documentRequests)
      .where(and(isNotNull(documentRequests.closedAt), lt(documentRequests.closedAt, cutoff)))
      .orderBy(asc(documentRequests.closedAt))
      .limit(TASK_BATCH);
    if (!rows.length) break;
    for (const r of rows) {
      await db.transaction(async (tx) => {
        // Accepted files belong to the CV or profile now; only uploads nobody reviewed go (returned ones are already deleted).
        const pending = await tx
          .select({ fileId: documentRequestItems.fileId })
          .from(documentRequestItems)
          .where(and(eq(documentRequestItems.requestId, r.id), eq(documentRequestItems.status, "uploaded"), isNotNull(documentRequestItems.fileId)));
        for (const p of pending) if (p.fileId) await softDeleteFile(p.fileId, { actorUserId: null, reason: "Document request deleted after the keep period", tx });
        await tx.delete(documentRequests).where(eq(documentRequests.id, r.id));
        await audit({ action: "document_request.removed", entityType: "document_request", entityId: r.id, actorType: "system", metadata: { code: r.code }, tx });
      });
      removed += 1;
    }
    if (rows.length < TASK_BATCH) break;
  }
  return removed;
}

/** document_requests.daily: expiry, stopping requests of people who cannot be asked, and retention always; reminders only while the switch is on. */
export async function runDocumentRequestsDaily(now: Date = new Date()): Promise<{ expired: number; stopped: number; reminded: number; removed: number }> {
  const expired = await expireOverdue(now);
  const stopped = await stopUnaskable(now);
  const reminded = (await featureOn("ops.document_requests")) ? await remindAccounts(now) : 0;
  const removed = await removeOld(now);
  return { expired, stopped, reminded, removed };
}
