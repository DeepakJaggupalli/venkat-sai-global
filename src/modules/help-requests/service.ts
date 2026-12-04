import "server-only";

import { and, asc, eq, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db, type DbOrTx } from "@/db";
import { countries, cvSubmissions, helpRequestEvents, helpRequests, organizations, users, workerCheckins } from "@/db/schema";
import type { HelpRequestOutcome, HelpRequestSource } from "@/db/schema/help-requests";
import { ActionError } from "@/lib/actions";
import { nextCode } from "@/lib/codes";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { normalizePhone } from "@/lib/validation";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import type { SessionUser } from "@/modules/identity/session";
import { notify } from "@/modules/notifications";
import { assertAssignableStaff } from "@/modules/operations/internal";
import { getSetting } from "@/modules/settings";
import { enqueueTask } from "@/server/tasks/queue";

import { alertNew, alertReminder, alertUpdate, helpRequestPath, processAlertsSoon, URGENT_ALERT_QUEUE, type HelpAlertFacts } from "./alerts";
import { HELP_KIND_LABELS } from "./labels";
import { findLinkedCv } from "./queries";
import { parseWorkerPhone, phoneLast4, remindAfterMinutes, shouldRealert } from "./rules";
import type { HelpRequestFormInput } from "./schemas";

/**
 * Urgent help requests from workers abroad: the worker's private check-in link and the People Portal raise them,
 * staff with candidates.manage work them (take, assign, notes, resolve) and a one-off task reminds the team when
 * nobody took one in time. One open request per worker: pressing again adds to it.
 */

const PERMISSION = "candidates.manage" as const;
export const REMIND_TASK = "help_requests.remind";
const CHECKIN_CODE = /^[0-9A-Z]{12}$/;
const LINK_ERROR = "This link does not work. Please message us on WhatsApp.";
const TOO_MANY = "Too many tries. Please call the help numbers on this page or message us on WhatsApp.";

type HelpRequestRow = typeof helpRequests.$inferSelect;

function staffOnly(ctx: StaffContext): void {
  if (!staffCan(ctx, PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

async function enforceLimits(limits: { key: string; limit: number }[]): Promise<void> {
  for (const l of limits) {
    if (!(await rateLimit(l.key, l.limit, 3600)).allowed) throw new ActionError(TOO_MANY, { code: "rate_limited" });
  }
}

// ---------------------------------------------------------------------------
// Workers: raise or add to the open request
// ---------------------------------------------------------------------------

/** Who is asking: the CV behind a check-in link, or a People Portal account (with its CV when linked). */
type Requester = {
  source: Extract<HelpRequestSource, "checkin_link" | "talent_portal">;
  cvSubmissionId: string | null;
  requesterUserId: string | null;
  /** E.164 number already on file (CV or account), called when the worker leaves the field empty. */
  phoneOnFile: string | null;
  cvCountry: string | null;
};

export type RaiseMeta = { ipHash: string | null; locale?: string | null };
export type RaiseResult = { code: string; merged: boolean; phoneLast4: string | null };

type Prepared = {
  input: HelpRequestFormInput;
  contactPhone: string | null;
  whatsappPhone: string | null;
  countryCode: string | null;
  message: string | null;
};

/** Phones and country before any write: field errors the worker can fix. */
async function prepare(requester: Requester, input: HelpRequestFormInput): Promise<Prepared> {
  let countryCode: string | null = null;
  if (input.countryCode) {
    const [known] = await db.select({ code: countries.code }).from(countries).where(eq(countries.code, input.countryCode)).limit(1);
    if (!known) throw new ActionError("Choose the country you are in from the list.", { code: "invalid_country", fieldErrors: { countryCode: ["Choose a country from the list"] } });
    countryCode = known.code;
  }
  const region = countryCode ?? requester.cvCountry;
  const contactPhone = parseWorkerPhone(input.contactPhone, region);
  if (input.contactPhone && !contactPhone) throw new ActionError("Check the phone number.", { code: "invalid_phone", fieldErrors: { contactPhone: ["Enter a phone number we can call, with the country code"] } });
  const whatsappPhone = parseWorkerPhone(input.whatsappPhone, region);
  if (input.whatsappPhone && !whatsappPhone) throw new ActionError("Check the WhatsApp number.", { code: "invalid_phone", fieldErrors: { whatsappPhone: ["Enter a WhatsApp number with the country code"] } });
  return { input, contactPhone, whatsappPhone: whatsappPhone && whatsappPhone !== contactPhone ? whatsappPhone : null, countryCode, message: input.message?.trim() || null };
}

function ownerFilter(requester: Requester): SQL {
  const conditions: SQL[] = [];
  if (requester.cvSubmissionId) conditions.push(eq(helpRequests.cvSubmissionId, requester.cvSubmissionId));
  if (requester.requesterUserId) conditions.push(eq(helpRequests.requesterUserId, requester.requesterUserId));
  return or(...conditions) ?? sql`false`;
}

async function findOpenForUpdate(tx: DbOrTx, requester: Requester): Promise<HelpRequestRow | null> {
  const [row] = await tx
    .select()
    .from(helpRequests)
    .where(and(ne(helpRequests.status, "resolved"), ownerFilter(requester)))
    .orderBy(asc(helpRequests.createdAt))
    .limit(1)
    .for("update");
  return row ?? null;
}

/** Name, trade, employer and country for the staff alert (read live from the CV and the account). */
async function alertFacts(tx: DbOrTx, id: string): Promise<HelpAlertFacts> {
  const requester = alias(users, "requester");
  const [row] = await tx
    .select({
      id: helpRequests.id,
      code: helpRequests.code,
      kind: helpRequests.kind,
      source: helpRequests.source,
      contactPhone: helpRequests.contactPhone,
      whatsappPhone: helpRequests.whatsappPhone,
      cvName: cvSubmissions.name,
      accountName: requester.displayName,
      trade: cvSubmissions.tradeLabel,
      employer: organizations.name,
      countryName: countries.name,
    })
    .from(helpRequests)
    .leftJoin(cvSubmissions, eq(cvSubmissions.id, helpRequests.cvSubmissionId))
    .leftJoin(requester, eq(requester.id, helpRequests.requesterUserId))
    .leftJoin(organizations, eq(organizations.id, cvSubmissions.placedOrganizationId))
    .leftJoin(countries, eq(countries.code, sql`coalesce(${helpRequests.countryCode}, ${cvSubmissions.preferredCountryCode})`))
    .where(eq(helpRequests.id, id))
    .limit(1);
  if (!row) throw new ActionError("Help request not found.", { code: "not_found" });
  const { cvName, accountName, ...facts } = row;
  return { ...facts, name: cvName ?? accountName };
}

async function addToOpen(tx: DbOrTx, open: HelpRequestRow, requester: Requester, p: Prepared, meta: RaiseMeta, now: Date): Promise<{ row: HelpRequestRow; alerted: boolean }> {
  const kindChanged = open.kind !== p.input.kind;
  const [event] = await tx
    .insert(helpRequestEvents)
    .values({ helpRequestId: open.id, action: "worker_update", note: p.message, metadata: { kind: p.input.kind, previousKind: open.kind, source: requester.source } })
    .returning({ id: helpRequestEvents.id });
  const alerted = shouldRealert({ lastAlertedAt: open.lastAlertedAt, now, kindChanged });
  const [row] = await tx
    .update(helpRequests)
    .set({
      kind: p.input.kind,
      message: open.message ?? p.message,
      contactPhone: p.contactPhone ?? open.contactPhone,
      whatsappPhone: p.whatsappPhone ?? open.whatsappPhone,
      countryCode: p.countryCode ?? open.countryCode,
      locale: meta.locale ?? open.locale,
      lastAlertedAt: alerted ? now : open.lastAlertedAt,
      updatedAt: now,
    })
    .where(eq(helpRequests.id, open.id))
    .returning();
  if (alerted) await alertUpdate({ ...(await alertFacts(tx, open.id)), eventId: event!.id, kindChanged, assigneeUserId: open.assignedToUserId }, tx);
  await audit({
    action: "help_request.worker_update",
    entityType: "help_request",
    entityId: open.id,
    actorUserId: requester.requesterUserId,
    actorType: requester.requesterUserId ? "user" : "anonymous",
    metadata: { code: open.code, kind: p.input.kind, source: requester.source },
    tx,
  });
  return { row: row!, alerted };
}

async function openOrAdd(requester: Requester, input: HelpRequestFormInput, meta: RaiseMeta): Promise<RaiseResult> {
  const p = await prepare(requester, input);
  const remindMinutes = remindAfterMinutes(await getSetting("help_requests.remind_after_minutes").catch(() => null));
  const result = await db.transaction(async (tx) => {
    const now = new Date();
    const open = await findOpenForUpdate(tx, requester);
    if (open) return { ...(await addToOpen(tx, open, requester, p, meta, now)), merged: true };

    const contactPhone = p.contactPhone ?? requester.phoneOnFile;
    if (!contactPhone) {
      throw new ActionError("We have no number for you yet. Enter a number we can call.", { code: "phone_required", fieldErrors: { contactPhone: ["Enter a number we can call"] } });
    }
    const code = await nextCode("HLP", { tx });
    // No conflict target: the one-open-request indexes are partial. A press that lost the race adds to the winner.
    const [created] = await tx
      .insert(helpRequests)
      .values({
        code,
        source: requester.source,
        kind: p.input.kind,
        cvSubmissionId: requester.cvSubmissionId,
        requesterUserId: requester.requesterUserId,
        message: p.message,
        contactPhone,
        whatsappPhone: p.whatsappPhone && p.whatsappPhone !== contactPhone ? p.whatsappPhone : null,
        countryCode: p.countryCode ?? requester.cvCountry,
        locale: meta.locale ?? null,
        lastAlertedAt: now,
        ipHash: meta.ipHash,
      })
      .onConflictDoNothing()
      .returning();
    if (!created) {
      const winner = await findOpenForUpdate(tx, requester);
      if (!winner) throw new ActionError("Please try again.", { code: "conflict" });
      return { ...(await addToOpen(tx, winner, requester, p, meta, now)), merged: true };
    }
    await tx.insert(helpRequestEvents).values({ helpRequestId: created.id, action: "created", metadata: { source: requester.source } });
    await audit({
      action: "help_request.created",
      entityType: "help_request",
      entityId: created.id,
      actorUserId: requester.requesterUserId,
      actorType: requester.requesterUserId ? "user" : "anonymous",
      metadata: { code, kind: created.kind, source: created.source },
      tx,
    });
    await alertNew(await alertFacts(tx, created.id), tx);
    await enqueueTask(REMIND_TASK, { helpRequestId: created.id }, { runAt: new Date(now.getTime() + remindMinutes * 60_000), dedupeKey: `${REMIND_TASK}:${created.id}`, tx });
    return { row: created, alerted: true, merged: false };
  });
  if (result.alerted) processAlertsSoon();
  logger.info("help request raised", { code: result.row.code, merged: result.merged, source: requester.source });
  return { code: result.row.code, merged: result.merged, phoneLast4: phoneLast4(result.row.contactPhone) };
}

/** From the worker's private check-in link (no sign-in: the 12-character code is the credential). */
export async function raiseFromCheckinLink(code: string, input: HelpRequestFormInput, meta: RaiseMeta): Promise<RaiseResult> {
  const linkCode = code.trim().toUpperCase();
  if (!CHECKIN_CODE.test(linkCode)) throw new ActionError(LINK_ERROR, { code: "not_found" });
  await enforceLimits([
    { key: `help:ip:${meta.ipHash ?? "unknown"}`, limit: 30 },
    { key: `help:link:${linkCode}`, limit: 6 },
  ]);
  const [cv] = await db
    .select({ id: cvSubmissions.id, phone: cvSubmissions.phone, countryCode: cvSubmissions.preferredCountryCode })
    .from(workerCheckins)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .where(eq(workerCheckins.code, linkCode))
    .limit(1);
  if (!cv) throw new ActionError(LINK_ERROR, { code: "not_found" });
  return openOrAdd({ source: "checkin_link", cvSubmissionId: cv.id, requesterUserId: null, phoneOnFile: normalizePhone(cv.phone), cvCountry: cv.countryCode }, input, meta);
}

/** From the People Portal (the caller has passed requireConsentedCandidate). The CV is linked by verified phone only. */
export async function raiseFromPortal(user: Pick<SessionUser, "id" | "phone" | "phoneVerifiedAt">, input: HelpRequestFormInput, meta: RaiseMeta): Promise<RaiseResult> {
  await enforceLimits([
    { key: `help:ip:${meta.ipHash ?? "unknown"}`, limit: 30 },
    { key: `help:user:${user.id}`, limit: 6 },
  ]);
  const cv = await findLinkedCv(user);
  return openOrAdd(
    { source: "talent_portal", cvSubmissionId: cv?.id ?? null, requesterUserId: user.id, phoneOnFile: user.phone ? normalizePhone(user.phone) : null, cvCountry: cv?.countryCode ?? null },
    input,
    meta,
  );
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

async function lockRequest(tx: DbOrTx, id: string): Promise<HelpRequestRow> {
  const [row] = await tx.select().from(helpRequests).where(eq(helpRequests.id, id)).limit(1).for("update");
  if (!row) throw new ActionError("Help request not found.", { code: "not_found" });
  return row;
}

function assertNotResolved(row: HelpRequestRow): void {
  if (row.status === "resolved") throw new ActionError("This request is already resolved.", { code: "invalid_state" });
}

/** "Take it": the caller works on the request (anyone with the permission may take over: it is urgent). */
export async function takeHelpRequest(ctx: StaffContext, id: string): Promise<void> {
  staffOnly(ctx);
  await db.transaction(async (tx) => {
    const row = await lockRequest(tx, id);
    assertNotResolved(row);
    if (row.status === "in_progress" && row.assignedToUserId === ctx.user.id) return;
    const now = new Date();
    await tx
      .update(helpRequests)
      .set({ status: "in_progress", assignedToUserId: ctx.user.id, acknowledgedAt: row.acknowledgedAt ?? now, updatedAt: now })
      .where(eq(helpRequests.id, id));
    await tx.insert(helpRequestEvents).values({ helpRequestId: id, action: "assigned", actorUserId: ctx.user.id, metadata: { assigneeUserId: ctx.user.id, previousAssigneeUserId: row.assignedToUserId } });
    await audit({ action: "help_request.assigned", entityType: "help_request", entityId: id, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: row.code, assigneeUserId: ctx.user.id, taken: true }, tx });
  });
}

/** Assign to a staff member with candidates.manage (in progress), or unassign (waiting again). */
export async function assignHelpRequest(ctx: StaffContext, id: string, assigneeUserId: string | null): Promise<void> {
  staffOnly(ctx);
  const assignee = assigneeUserId ? await assertAssignableStaff(assigneeUserId, PERMISSION) : null;
  const notified = await db.transaction(async (tx) => {
    const row = await lockRequest(tx, id);
    assertNotResolved(row);
    const to = assignee?.id ?? null;
    if (row.assignedToUserId === to) return false;
    const now = new Date();
    await tx
      .update(helpRequests)
      .set(to ? { status: "in_progress", assignedToUserId: to, acknowledgedAt: row.acknowledgedAt ?? now, updatedAt: now } : { status: "open", assignedToUserId: null, updatedAt: now })
      .where(eq(helpRequests.id, id));
    await tx.insert(helpRequestEvents).values({ helpRequestId: id, action: "assigned", actorUserId: ctx.user.id, metadata: { assigneeUserId: to, previousAssigneeUserId: row.assignedToUserId } });
    await audit({ action: "help_request.assigned", entityType: "help_request", entityId: id, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: row.code, assigneeUserId: to }, tx });
    if (!assignee || assignee.id === ctx.user.id) return false;
    const facts = await alertFacts(tx, id);
    await notify(
      {
        event: "work.assigned",
        recipients: [{ userId: assignee.id }],
        data: { assignedBy: ctx.user.displayName, kindLabel: "help request", title: `${HELP_KIND_LABELS[facts.kind]}${facts.name ? ` - ${facts.name}` : ""}`, code: facts.code, priority: "urgent" },
        link: helpRequestPath(id),
      },
      { tx, queue: URGENT_ALERT_QUEUE },
    );
    return true;
  });
  if (notified) processAlertsSoon();
}

/** A staff note on the timeline (any status). */
export async function addHelpRequestNote(ctx: StaffContext, id: string, note: string): Promise<void> {
  staffOnly(ctx);
  await db.transaction(async (tx) => {
    const row = await lockRequest(tx, id);
    await tx.insert(helpRequestEvents).values({ helpRequestId: id, action: "note", actorUserId: ctx.user.id, note: note.trim() });
    await tx.update(helpRequests).set({ updatedAt: new Date() }).where(eq(helpRequests.id, id));
    await audit({ action: "help_request.note_added", entityType: "help_request", entityId: id, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: row.code }, tx });
  });
}

/** Close with what happened and a note. There is no reopen: a new press opens a new request. */
export async function resolveHelpRequest(ctx: StaffContext, id: string, input: { outcome: HelpRequestOutcome; note: string }): Promise<void> {
  staffOnly(ctx);
  await db.transaction(async (tx) => {
    const row = await lockRequest(tx, id);
    assertNotResolved(row);
    const now = new Date();
    const note = input.note.trim();
    await tx
      .update(helpRequests)
      .set({ status: "resolved", outcome: input.outcome, resolutionNote: note, resolvedAt: now, resolvedByUserId: ctx.user.id, updatedAt: now })
      .where(eq(helpRequests.id, id));
    await tx.insert(helpRequestEvents).values({ helpRequestId: id, action: "resolved", actorUserId: ctx.user.id, note, metadata: { outcome: input.outcome } });
    await audit({ action: "help_request.resolved", entityType: "help_request", entityId: id, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: row.code, outcome: input.outcome }, tx });
  });
}

// ---------------------------------------------------------------------------
// Task
// ---------------------------------------------------------------------------

/**
 * Task help_requests.remind: once, when nobody took the request in time. Runs even if the switch was turned off
 * since (requests already raised must be handled). Returns whether a reminder was sent.
 */
export async function remindIfUnattended(id: string, now: Date = new Date()): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(helpRequests).where(eq(helpRequests.id, id)).limit(1).for("update");
    if (!row || row.status !== "open" || row.remindedAt) return false;
    await tx.update(helpRequests).set({ remindedAt: now, lastAlertedAt: now, updatedAt: now }).where(eq(helpRequests.id, id));
    await tx.insert(helpRequestEvents).values({ helpRequestId: id, action: "reminded" });
    await alertReminder({ ...(await alertFacts(tx, id)), createdAt: row.createdAt, now }, tx);
    await audit({ action: "help_request.reminded", entityType: "help_request", entityId: id, actorType: "system", metadata: { code: row.code }, tx });
    return true;
  });
}
