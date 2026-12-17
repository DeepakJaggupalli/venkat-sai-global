import "server-only";

import { and, desc, eq, inArray, isNull, lt } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { callbackRequests, cvSubmissions, cvSubmissionStageEvents } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { nextCode } from "@/lib/codes";
import { rateLimit } from "@/lib/rate-limit";
import { audit, logDataAccess, logSecurityEvent } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { notifyStaff } from "@/modules/notifications";
import { findOrCreateInboundLead } from "@/modules/operations/leads";
import { createStaffTask } from "@/modules/operations/work";
import { getSetting } from "@/modules/settings";
import { assertFeature } from "@/modules/settings/feature-gate";

import {
  applyOutcome,
  CALLBACK_LANGUAGE_LABELS,
  CALLBACK_PATH,
  CALLBACK_PERMISSION,
  CALLBACK_STALE_DAYS,
  CALLBACK_TIME_ZONE,
  CALLBACK_TOPIC_LABELS,
  CALLBACK_WINDOW_LABELS,
  callbackAdminHref,
  clampKeepDays,
  followUpWindow,
  windowFor,
  type CallWindow,
} from "./rules";
import type { CallbackCvInput, CallbackOutcomeInput, CallbackRequestInput } from "./schemas";
import type { CallbackSubmitResult } from "./types";

/**
 * "Request a call back": the public form (no account; honeypot, rate limits, consent) and the staff queue (outcomes,
 * logged number reveal, one-click task or CV). Never the name or the number in alerts, audit metadata or logs.
 */

type CallbackRow = typeof callbackRequests.$inferSelect;

async function enforceLimits(limits: { key: string; limit: number; windowSeconds: number }[]): Promise<void> {
  for (const l of limits) {
    const result = await rateLimit(l.key, l.limit, l.windowSeconds);
    if (!result.allowed) throw new ActionError("You have asked for several call backs in a short time. Please wait a little, or call or WhatsApp us.", { code: "rate_limited" });
  }
}

function resultOf(row: Pick<CallbackRow, "code" | "dueAt" | "timeWindow">): CallbackSubmitResult {
  return { code: row.code, dueAt: row.dueAt.toISOString(), timeWindow: row.timeWindow };
}

/**
 * Public form. Honeypot hits are dropped silently (security event only); per-IP and per-number limits as the contact
 * form. While the same number already has an open request, that one is answered again instead of a second request
 * (one call is enough). Employer enquiries create or join a lead. Staff with candidates.manage get an in-app alert.
 */
export async function submitCallbackRequest(input: CallbackRequestInput, meta: { ipHash: string | null; customAnswers?: Record<string, string | number | boolean> | null }, now: Date = new Date()): Promise<CallbackSubmitResult> {
  await assertFeature("site.callbacks");
  if (input.website?.trim()) {
    await logSecurityEvent({ type: "form_honeypot_triggered", severity: "info", metadata: { form: "callback" } });
    return { code: null, dueAt: null, timeWindow: input.timeWindow };
  }
  if (!input.consentToContact) throw new ActionError("Please agree that we may phone you about this request.", { fieldErrors: { consentToContact: ["Required"] } });
  await enforceLimits([
    ...(meta.ipHash
      ? [
          { key: `callback:ip:${meta.ipHash}`, limit: 5, windowSeconds: 10 * 60 },
          { key: `callback:ip-day:${meta.ipHash}`, limit: 20, windowSeconds: 24 * 60 * 60 },
        ]
      : []),
    { key: `callback:phone:${input.phone}`, limit: 5, windowSeconds: 60 * 60 },
  ]);

  const [existing] = await db
    .select({ code: callbackRequests.code, dueAt: callbackRequests.dueAt, timeWindow: callbackRequests.timeWindow })
    .from(callbackRequests)
    .where(and(eq(callbackRequests.phone, input.phone), eq(callbackRequests.status, "open")))
    .orderBy(desc(callbackRequests.createdAt))
    .limit(1);
  if (existing) return resultOf(existing);

  const policyVersion = await getSetting("privacy.policy_version");
  const due = windowFor(input.timeWindow, now);

  return db.transaction(async (tx) => {
    const code = await nextCode("CBK", { tx });
    const lead =
      input.topic === "employer"
        ? await findOrCreateInboundLead(
            {
              type: "employer",
              source: "website_form",
              sourceDetail: CALLBACK_PATH,
              name: input.name,
              phone: input.phone,
              interest: `Call-back request ${code}`,
              consentToContact: true,
              utm: input.sourcePage ? { landingPath: input.sourcePage } : undefined,
            },
            tx,
          )
        : null;
    const [row] = await tx
      .insert(callbackRequests)
      .values({
        code,
        name: input.name,
        phone: input.phone,
        timeWindow: input.timeWindow,
        language: input.language,
        topic: input.topic,
        dueAt: due.dueAt,
        dueBy: due.dueBy,
        leadId: lead?.id ?? null,
        consentToContact: true,
        privacyNoticeVersion: policyVersion,
        locale: input.locale,
        sourcePage: input.sourcePage ?? null,
        ipHash: meta.ipHash,
        // Answers to the staff-defined extra questions (form-fields module); kept and deleted with the record.
        customAnswers: meta.customAnswers ?? null,
      })
      .returning();
    await audit({
      action: "callback.requested",
      entityType: "callback_request",
      entityId: row!.id,
      actorType: "anonymous",
      actorUserId: null,
      metadata: { code, topic: input.topic, timeWindow: input.timeWindow, language: input.language, leadId: lead?.id ?? null },
      tx,
    });
    await notifyStaff(
      {
        event: "callback.requested",
        permission: CALLBACK_PERMISSION,
        data: { code, topic: CALLBACK_TOPIC_LABELS[input.topic], window: CALLBACK_WINDOW_LABELS[input.timeWindow], language: CALLBACK_LANGUAGE_LABELS[input.language] },
        link: callbackAdminHref(row!.id),
        channels: ["in_app"],
        dedupeKey: `callback-requested:${row!.id}`,
      },
      { tx },
    );
    return resultOf(row!);
  });
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

async function assertQueueStaff(ctx: StaffContext): Promise<void> {
  await assertFeature("site.callbacks");
  if (!staffCan(ctx, CALLBACK_PERMISSION)) throw new ActionError("You do not have permission to work on call-back requests.", { code: "forbidden" });
}

async function lockRequest(tx: DbOrTx, id: string): Promise<CallbackRow> {
  const [row] = await tx.select().from(callbackRequests).where(eq(callbackRequests.id, id)).for("update").limit(1);
  if (!row) throw new ActionError("This call-back request no longer exists.", { code: "not_found" });
  return row;
}

/** "Assign to me" on an open request. */
export async function assignCallbackToMe(ctx: StaffContext, id: string): Promise<void> {
  await assertQueueStaff(ctx);
  await db.transaction(async (tx) => {
    const row = await lockRequest(tx, id);
    if (row.status !== "open") throw new ActionError("This request is already closed.");
    if (row.assignedToUserId === ctx.user.id) return;
    await tx.update(callbackRequests).set({ assignedToUserId: ctx.user.id, updatedAt: new Date() }).where(eq(callbackRequests.id, id));
    await audit({ action: "callback.assigned", entityType: "callback_request", entityId: id, actorUserId: ctx.user.id, actorType: "staff", metadata: { assignedToUserId: ctx.user.id }, tx });
  });
}

/**
 * Log one call. Reached, wrong number and not interested close the request; no answer moves it to the next window
 * (closed after the third call); follow-up keeps it open at the day and window staff chose. Audited as
 * callback.outcome_logged (counted by the staff performance report: do not rename).
 */
export async function logCallbackOutcome(ctx: StaffContext, input: CallbackOutcomeInput, now: Date = new Date()): Promise<{ closed: boolean; outcome: CallbackOutcomeInput["outcome"] }> {
  await assertQueueStaff(ctx);
  let followUp: CallWindow | null = null;
  if (input.outcome === "follow_up") {
    const window = followUpWindow(input.followUpDate!, input.followUpWindow!, now);
    if ("error" in window) throw new ActionError(window.error, { fieldErrors: { followUpDate: [window.error] } });
    followUp = window;
  }
  return db.transaction(async (tx) => {
    const row = await lockRequest(tx, input.id);
    if (row.status !== "open") throw new ActionError("This request is already closed.");
    const patch = applyOutcome(row, input.outcome, now, followUp);
    await tx
      .update(callbackRequests)
      .set({
        lastOutcome: input.outcome,
        attempts: patch.attempts,
        lastCalledAt: now,
        lastCalledByUserId: ctx.user.id,
        assignedToUserId: row.assignedToUserId ?? ctx.user.id,
        staffNote: input.staffNote ? input.staffNote : row.staffNote,
        dueAt: patch.dueAt,
        dueBy: patch.dueBy,
        ...(patch.close ? { status: "closed" as const, closedAt: now, closedByUserId: ctx.user.id } : {}),
        updatedAt: now,
      })
      .where(eq(callbackRequests.id, row.id));
    await audit({
      action: "callback.outcome_logged",
      entityType: "callback_request",
      entityId: row.id,
      actorUserId: ctx.user.id,
      actorType: "staff",
      metadata: { outcome: input.outcome, attempts: patch.attempts },
      tx,
    });
    if (patch.close) {
      await audit({
        action: "callback.closed",
        entityType: "callback_request",
        entityId: row.id,
        actorUserId: ctx.user.id,
        actorType: "staff",
        metadata: { outcome: input.outcome, autoClosed: patch.autoClosed },
        tx,
      });
    }
    return { closed: patch.close, outcome: input.outcome };
  });
}

/** The full number (candidates.view_contact as well), logged in the data access log and the audit trail. */
export async function revealCallbackPhone(ctx: StaffContext, id: string): Promise<string> {
  await assertQueueStaff(ctx);
  if (!staffCan(ctx, "candidates.view_contact")) throw new ActionError("You do not have permission to see contact details.", { code: "forbidden" });
  const [row] = await db.select({ phone: callbackRequests.phone }).from(callbackRequests).where(eq(callbackRequests.id, id)).limit(1);
  if (!row) throw new ActionError("This call-back request no longer exists.", { code: "not_found" });
  await logDataAccess({ actorUserId: ctx.user.id, subjectType: "callback_request", subjectId: id, dataCategory: "contact", accessType: "reveal", reason: "call-back request: number to call" });
  await audit({ action: "callback.phone_revealed", entityType: "callback_request", entityId: id, actorUserId: ctx.user.id, actorType: "staff" });
  return row.phone;
}

/** One click: a staff task "Call back VSG-CBK-000123 (topic)" for me, due at the request's window. */
export async function createCallbackTask(ctx: StaffContext, id: string): Promise<{ taskId: string }> {
  await assertQueueStaff(ctx);
  const [row] = await db.select().from(callbackRequests).where(eq(callbackRequests.id, id)).limit(1);
  if (!row) throw new ActionError("This call-back request no longer exists.", { code: "not_found" });
  if (row.taskId) throw new ActionError("This request already has a task.");
  if (row.status !== "open") throw new ActionError("This request is already closed.");
  const when = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: CALLBACK_TIME_ZONE }).format(row.dueAt);
  const task = await createStaffTask(ctx, {
    title: `Call back ${row.code} (${CALLBACK_TOPIC_LABELS[row.topic].toLowerCase()})`,
    description: `${CALLBACK_WINDOW_LABELS[row.timeWindow]}, India time, ${when}. Language: ${CALLBACK_LANGUAGE_LABELS[row.language]}. Open the request in Call-backs to see the number and log the call: ${callbackAdminHref(row.id)}`,
    priority: "normal",
    dueAt: row.dueAt,
    assignedToUserId: ctx.user.id,
  });
  const linked = await db
    .update(callbackRequests)
    .set({ taskId: task.id, updatedAt: new Date() })
    .where(and(eq(callbackRequests.id, row.id), isNull(callbackRequests.taskId)))
    .returning({ id: callbackRequests.id });
  if (linked.length) await audit({ action: "callback.task_created", entityType: "callback_request", entityId: row.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { taskId: task.id } });
  return { taskId: task.id };
}

/**
 * One click: link the newest CV with the same number, or make a CV (source "staff", the trade typed by staff) with its
 * first stage, audited as cv_submission.created. Not for employer enquiries.
 */
export async function makeCallbackCv(ctx: StaffContext, input: CallbackCvInput): Promise<{ cvSubmissionId: string; code: string; created: boolean }> {
  await assertQueueStaff(ctx);
  return db.transaction(async (tx) => {
    const row = await lockRequest(tx, input.id);
    if (row.cvSubmissionId) throw new ActionError("This request already has a CV.");
    if (row.topic === "employer") throw new ActionError("Employer enquiries go to leads, not CVs.");
    const [existing] = await tx
      .select({ id: cvSubmissions.id, code: cvSubmissions.code })
      .from(cvSubmissions)
      .where(eq(cvSubmissions.phone, row.phone))
      .orderBy(desc(cvSubmissions.createdAt))
      .limit(1);
    let cv: { id: string; code: string; created: boolean };
    if (existing) {
      cv = { ...existing, created: false };
    } else {
      const code = await nextCode("CV", { tx });
      const [created] = await tx
        .insert(cvSubmissions)
        .values({
          code,
          name: row.name,
          phone: row.phone,
          tradeLabel: input.tradeLabel,
          tradeOther: input.tradeLabel,
          source: "staff",
          consentToContact: true,
          privacyNoticeVersion: row.privacyNoticeVersion,
          sourcePage: CALLBACK_PATH,
        })
        .returning({ id: cvSubmissions.id });
      await tx.insert(cvSubmissionStageEvents).values({ submissionId: created!.id, fromStatus: null, toStatus: "received", changedByUserId: ctx.user.id });
      await audit({ action: "cv_submission.created", entityType: "cv_submission", entityId: created!.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { source: "callback", reference: code }, tx });
      cv = { id: created!.id, code, created: true };
    }
    await tx.update(callbackRequests).set({ cvSubmissionId: cv.id, updatedAt: new Date() }).where(eq(callbackRequests.id, row.id));
    await audit({ action: "callback.cv_linked", entityType: "callback_request", entityId: row.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { cvSubmissionId: cv.id, created: cv.created }, tx });
    return { cvSubmissionId: cv.id, code: cv.code, created: cv.created };
  });
}


// ---------------------------------------------------------------------------
// Daily task
// ---------------------------------------------------------------------------

const BATCH = 200;
const MAX_BATCHES = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * callbacks.daily (runs while the switch is off too; idempotent, batched): open requests whose window ended more than
 * CALLBACK_STALE_DAYS ago close as "no answer" (system), then closed requests older than callbacks.keep_days are
 * deleted with their name and number. Counts only.
 */
export async function runCallbacksDaily(now: Date = new Date()): Promise<{ closed: number; deleted: number }> {
  const staleBefore = new Date(now.getTime() - CALLBACK_STALE_DAYS * DAY_MS);
  let closed = 0;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const due = await db
      .select({ id: callbackRequests.id })
      .from(callbackRequests)
      .where(and(eq(callbackRequests.status, "open"), lt(callbackRequests.dueBy, staleBefore)))
      .limit(BATCH);
    if (!due.length) break;
    const rows = await db
      .update(callbackRequests)
      .set({ status: "closed", closedAt: now, lastOutcome: "no_answer", updatedAt: now })
      .where(and(inArray(callbackRequests.id, due.map((r) => r.id)), eq(callbackRequests.status, "open")))
      .returning({ id: callbackRequests.id });
    for (const row of rows) {
      await audit({ action: "callback.closed", entityType: "callback_request", entityId: row.id, actorType: "system", metadata: { outcome: "no_answer", autoClosed: true, reason: "stale" } });
    }
    closed += rows.length;
    if (due.length < BATCH) break;
  }

  const keepDays = clampKeepDays(await getSetting("callbacks.keep_days"));
  const deleteBefore = new Date(now.getTime() - keepDays * DAY_MS);
  let deleted = 0;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const due = await db
      .select({ id: callbackRequests.id })
      .from(callbackRequests)
      .where(and(eq(callbackRequests.status, "closed"), lt(callbackRequests.closedAt, deleteBefore)))
      .limit(BATCH);
    if (!due.length) break;
    const rows = await db
      .delete(callbackRequests)
      .where(and(inArray(callbackRequests.id, due.map((r) => r.id)), eq(callbackRequests.status, "closed")))
      .returning({ id: callbackRequests.id });
    deleted += rows.length;
    if (due.length < BATCH) break;
  }
  if (deleted) await audit({ action: "callback.retention_deleted", entityType: "callback_request", actorType: "system", metadata: { count: deleted, keepDays } });
  return { closed, deleted };
}
