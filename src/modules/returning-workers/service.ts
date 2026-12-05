import "server-only";

import { and, between, eq, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";

import { verifiedPhone } from "@/app/talent/_lib/dashboard-queries";
import { db, type DbOrTx } from "@/db";
import { candidateProfiles, countries, cvSubmissions, users, workerReturns } from "@/db/schema";
import type { WorkerReturnSource } from "@/db/schema/worker-returns";
import { ActionError } from "@/lib/actions";
import { absoluteUrl } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { audit, logDataAccess } from "@/modules/audit";
import { candidateIsMinorSql } from "@/modules/candidates/minor-sql";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import type { SessionUser } from "@/modules/identity/session";
import { notify, notifyStaff } from "@/modules/notifications";
import { notifyBusinessInbox } from "@/modules/operations/business-inbox";
import { whatsappChatHref } from "@/modules/operations/cv-matching";
import { featureOn } from "@/modules/settings/feature-gate";
import { addDays } from "@/modules/training/rules";

import { cvsForPhone, officeToday, placementContext, remindDaysBefore, type PlacementCv, type ReturnRow } from "./queries";
import {
  activeNewJourney,
  checkDates,
  closedRetentionCutoff,
  decideStaffSave,
  decideWorkerReport,
  departedAt,
  dueForReminder,
  latestDeparted,
  NEXT_JOB_PATH,
  RETURNING_PATH,
  shortDate,
  staleCutoff,
  staleVerdict,
  welcomeBackText,
  type DateField,
  type ReportDecision,
} from "./rules";
import type { CloseReturnInput, ReopenReturnInput, StaffReturnInput, WorkerReturnInput } from "./schemas";

/**
 * Returning workers: server-only writes and the daily task. One row per placement (a CV at Departed), changed in a
 * transaction under a row lock: insert on conflict do nothing, then select for update and apply the pure decide rule.
 * Closing and reopening are conditional updates, so each happens once. The worker's note and the staff note never go
 * into notifications, audit metadata or logs. This module never writes to cv_submissions.
 */

const PERMISSION = "candidates.manage" as const;
const REPORT_LIMIT = 10;
const TASK_BATCH = 500;

function staffOnly(ctx: StaffContext): void {
  if (!staffCan(ctx, PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

export async function returningWorkersOn(): Promise<boolean> {
  return featureOn("ops.returning_workers");
}

async function assertNotTooMany(userId: string): Promise<void> {
  if (!(await rateLimit(`worker-return:user:${userId}`, REPORT_LIMIT, 3600)).allowed) {
    throw new ActionError("Too many changes in a short time. Please try again later.", { code: "rate_limited" });
  }
}

const notLinked = () => new ActionError("We could not find a job abroad that we placed you in with this mobile number.", { code: "not_found" });

/** Only countries of the taxonomy are stored (a CHECK cannot look at another table), in the order given. */
async function knownCountries(codes: readonly string[]): Promise<{ code: string; name: string }[]> {
  if (!codes.length) return [];
  const rows = await db.select({ code: countries.code, name: countries.name }).from(countries).where(and(inArray(countries.code, [...codes]), eq(countries.isActive, true)));
  const byCode = new Map(rows.map((r) => [r.code, r]));
  return codes.flatMap((code) => byCode.get(code) ?? []);
}

/** Refuse dates out of range for the situation, with a message per field (catalogue keys for workers, English for staff). */
function assertDates(input: Parameters<typeof checkDates>[0], placement: PlacementCv, message: (field: DateField) => string): void {
  const bad = checkDates(input, officeToday(), officeToday(departedAt(placement)));
  if (bad.length) throw new ActionError("Please check the dates.", { code: "invalid_date", fieldErrors: Object.fromEntries(bad.map((field) => [field, [message(field)]])) });
}

const STAFF_DATE_MESSAGES: Record<DateField, string> = {
  availableFrom: "Enter a day from 30 days ago to a year ahead",
  returnedOn: "Enter a day after the travel date and not in the future",
  contractEndsOn: "Enter a day after the travel date, from 60 days ago to two years ahead",
};

type ReportFields = Pick<WorkerReturnInput, "situation" | "returnedOn" | "availableFrom" | "contractEndsOn" | "trades">;
type RowValues = Omit<typeof workerReturns.$inferInsert, "id" | "cvSubmissionId" | "createdAt">;

/** The columns a report sets. Fields the situation does not use are cleared; reopening clears the close together. */
function reportValues(current: ReturnRow | null, decision: ReportDecision, input: ReportFields, countryCodes: string[], now: Date): Omit<RowValues, "source"> {
  const available = decision.status === "available";
  return {
    status: decision.status,
    contractEndsOn: available ? null : (input.contractEndsOn ?? null),
    returnedOn: available ? (input.returnedOn ?? null) : null,
    availableFrom: available ? (input.availableFrom ?? null) : null,
    availableSince: available ? (decision.becameAvailable ? now : (current?.availableSince ?? now)) : null,
    countryCodes,
    trades: input.trades,
    remindedAt: decision.resetReminder ? null : (current?.remindedAt ?? null),
    ...(decision.reopened ? { outcome: null, closedAt: null, closedByUserId: null, newCvSubmissionId: null } : {}),
  };
}

async function lockedRow(tx: DbOrTx, cvSubmissionId: string): Promise<ReturnRow | null> {
  const [row] = await tx.select().from(workerReturns).where(eq(workerReturns.cvSubmissionId, cvSubmissionId)).for("update").limit(1);
  return row ?? null;
}

/**
 * Insert the first report for a placement or update the locked row. Two reports at the same moment cannot both
 * insert (unique index on the CV): the loser applies its change on top of the winner's row.
 */
async function upsertReturn(
  tx: DbOrTx,
  cvSubmissionId: string,
  build: (current: ReturnRow | null) => { decision: ReportDecision; values: RowValues },
): Promise<{ row: ReturnRow; decision: ReportDecision }> {
  let current = await lockedRow(tx, cvSubmissionId);
  if (!current) {
    const first = build(null);
    const [inserted] = await tx
      .insert(workerReturns)
      .values({ cvSubmissionId, ...first.values })
      .onConflictDoNothing({ target: workerReturns.cvSubmissionId })
      .returning();
    if (inserted) return { row: inserted, decision: first.decision };
    current = await lockedRow(tx, cvSubmissionId);
    if (!current) throw new Error("worker return row vanished after a conflict");
  }
  const next = build(current);
  const [row] = await tx
    .update(workerReturns)
    .set({ ...next.values, updatedAt: new Date() })
    .where(eq(workerReturns.id, current.id))
    .returning();
  return { row: row!, decision: next.decision };
}

/** In-app alert to candidates.manage staff and the business inbox copy: names, trade, dates and wishes only. */
async function alertWorkerBack(tx: DbOrTx, row: ReturnRow, placement: PlacementCv, wanted: { name: string }[]): Promise<void> {
  const data = {
    code: placement.code,
    name: placement.name,
    trade: placement.trade,
    countryName: placement.countryName,
    availableFrom: row.availableFrom ? shortDate(row.availableFrom) : null,
    countries: wanted.map((c) => c.name).join(", ") || null,
    trades: row.trades.join(", ") || null,
  };
  const since = row.availableSince?.getTime() ?? 0;
  await notifyStaff(
    { event: "returning.worker_back", permission: PERMISSION, data: { ...data, forStaff: true }, link: RETURNING_PATH, channels: ["in_app"], dedupeKey: `returning.worker_back:${row.id}:${since}` },
    { tx },
  );
  await notifyBusinessInbox({ event: "returning.worker_back", data, link: RETURNING_PATH }, tx);
}

// ---------------------------------------------------------------------------
// Workers (People Portal)
// ---------------------------------------------------------------------------

/** The account's placement (latest Departed CV of its verified number) and every CV of that number. */
async function ownPlacement(user: Pick<SessionUser, "phone" | "phoneVerifiedAt">): Promise<{ placement: PlacementCv; all: PlacementCv[] }> {
  const phone = verifiedPhone(user);
  if (!phone) throw notLinked();
  const all = await cvsForPhone(phone);
  const placement = latestDeparted(all);
  if (!placement) throw notLinked();
  return { placement, all };
}

export type WorkerReportResult = { status: "available" | "abroad"; alerted: boolean };

/**
 * "I am back" or "I am still abroad until …" from the People Portal. The placement comes from the account's verified
 * number on the server. Staff are alerted when the row becomes available; a worker who already applied again (a newer
 * CV journey) is pointed to it instead (new_journey).
 */
export async function reportReturnAsWorker(user: SessionUser, input: WorkerReturnInput): Promise<WorkerReportResult> {
  await assertNotTooMany(user.id);
  const { placement, all } = await ownPlacement(user);
  assertDates(input, placement, (field) => `errors.${field}`);
  const wanted = await knownCountries(input.countryCodes);
  const journey = activeNewJourney(all, placement);
  const now = new Date();
  return db.transaction(async (tx) => {
    const { row, decision } = await upsertReturn(tx, placement.id, (current) => {
      const state = current ? { status: current.status, contractEndsOn: current.contractEndsOn } : null;
      const decided = decideWorkerReport(state, input.situation, { contractEndsOn: input.contractEndsOn ?? null, newJourney: journey !== null && (!current || current.status === "closed") });
      if (decided === "new_journey") throw new ActionError(`You have already applied again (reference ${journey?.code ?? ""}). Follow it on your dashboard.`, { code: "new_journey" });
      const values = { ...reportValues(current, decided, input, wanted.map((c) => c.code), now), source: "talent_portal" as const, workerNote: input.note || null, updatedByUserId: user.id };
      return { decision: decided, values };
    });
    await audit({ action: "worker_return.reported", entityType: "worker_return", entityId: row.id, actorType: "user", actorUserId: user.id, metadata: { status: row.status, source: "talent_portal" }, tx });
    if (decision.alert) await alertWorkerBack(tx, row, placement, wanted);
    return { status: decision.status, alerted: decision.alert };
  });
}

/**
 * "I do not need a job now": closes the open returns of every placement with the account's verified number (outcome
 * not_looking). It only reduces processing, so it needs no age gate and works while the switch is off.
 */
export async function withdrawReturnAsWorker(user: SessionUser): Promise<{ closed: number }> {
  const phone = verifiedPhone(user);
  if (!phone) throw notLinked();
  await assertNotTooMany(user.id);
  const now = new Date();
  return db.transaction(async (tx) => {
    const closed = await tx
      .update(workerReturns)
      .set({ status: "closed", outcome: "not_looking", closedAt: now, closedByUserId: user.id, source: "talent_portal", updatedByUserId: user.id, updatedAt: now })
      .where(and(ne(workerReturns.status, "closed"), inArray(workerReturns.cvSubmissionId, tx.select({ id: cvSubmissions.id }).from(cvSubmissions).where(eq(cvSubmissions.phone, phone)))))
      .returning({ id: workerReturns.id });
    if (!closed.length) throw new ActionError("There is nothing to stop.", { code: "nothing_open" });
    for (const r of closed) {
      await audit({ action: "worker_return.withdrawn", entityType: "worker_return", entityId: r.id, actorType: "user", actorUserId: user.id, metadata: { source: "talent_portal" satisfies WorkerReturnSource }, tx });
    }
    return { closed: closed.length };
  });
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

function laterPlacement(latest: PlacementCv | null) {
  return new ActionError(`A later placement exists${latest ? ` (CV ${latest.code})` : ""}. Record the return there.`, { code: "invalid_state" });
}

/**
 * Staff record the return after a call (candidates.manage): only on the latest Departed CV of its number. No alert
 * (staff already know); a new contract end sends the reminder again.
 */
export async function saveReturnByStaff(ctx: StaffContext, input: StaffReturnInput): Promise<{ id: string; cvSubmissionId: string }> {
  staffOnly(ctx);
  const context = await placementContext(input.cvSubmissionId);
  if (!context) throw new ActionError("CV not found.", { code: "not_found" });
  if (context.cv.status !== "departed") throw new ActionError("Only a worker who travelled (CV stage Departed) can be recorded as returning.", { code: "invalid_state" });
  if (context.latest?.id !== context.cv.id) throw laterPlacement(context.latest);
  assertDates(input, context.cv, (field) => STAFF_DATE_MESSAGES[field]);
  const wanted = await knownCountries(input.countryCodes);
  const now = new Date();
  return db.transaction(async (tx) => {
    const { row } = await upsertReturn(tx, context.cv.id, (current) => {
      const decision = decideStaffSave(current ? { status: current.status, contractEndsOn: current.contractEndsOn } : null, input.situation, input.contractEndsOn ?? null);
      const values = { ...reportValues(current, decision, input, wanted.map((c) => c.code), now), source: "staff" as const, staffNote: input.staffNote || null, updatedByUserId: ctx.user.id };
      return { decision, values };
    });
    await audit({ action: "worker_return.updated", entityType: "worker_return", entityId: row.id, actorType: "staff", actorUserId: ctx.user.id, metadata: { status: row.status }, tx });
    return { id: row.id, cvSubmissionId: row.cvSubmissionId };
  });
}

async function loadRow(id: string): Promise<(ReturnRow & { phone: string }) | null> {
  const [row] = await db.select({ r: workerReturns, phone: cvSubmissions.phone }).from(workerReturns).innerJoin(cvSubmissions, eq(cvSubmissions.id, workerReturns.cvSubmissionId)).where(eq(workerReturns.id, id)).limit(1);
  return row ? { ...row.r, phone: row.phone } : null;
}

/**
 * Close a row with an outcome (once). "Redeployed" may link the new CV journey: another CV with the SAME number.
 */
export async function closeReturn(ctx: StaffContext, input: CloseReturnInput): Promise<{ cvSubmissionId: string }> {
  staffOnly(ctx);
  const row = await loadRow(input.id);
  if (!row) throw new ActionError("Record not found.", { code: "not_found" });
  const newCvId = input.outcome === "redeployed" ? (input.newCvSubmissionId ?? null) : null;
  if (newCvId) {
    const [linked] = await db.select({ id: cvSubmissions.id }).from(cvSubmissions).where(and(eq(cvSubmissions.id, newCvId), eq(cvSubmissions.phone, row.phone), ne(cvSubmissions.id, row.cvSubmissionId))).limit(1);
    if (!linked) throw new ActionError("Choose a new application with the same mobile number.", { code: "invalid", fieldErrors: { newCvSubmissionId: ["Choose a new application with the same mobile number"] } });
  }
  return db.transaction(async (tx) => {
    const now = new Date();
    const [closed] = await tx
      .update(workerReturns)
      .set({
        status: "closed",
        outcome: input.outcome,
        newCvSubmissionId: newCvId,
        closedAt: now,
        closedByUserId: ctx.user.id,
        ...(input.note ? { staffNote: input.note } : {}),
        updatedByUserId: ctx.user.id,
        updatedAt: now,
      })
      .where(and(eq(workerReturns.id, input.id), ne(workerReturns.status, "closed")))
      .returning({ cvSubmissionId: workerReturns.cvSubmissionId });
    if (!closed) throw new ActionError("This record is already closed.", { code: "invalid_state" });
    await audit({ action: "worker_return.closed", entityType: "worker_return", entityId: input.id, actorType: "staff", actorUserId: ctx.user.id, metadata: { outcome: input.outcome, linkedNewCv: newCvId !== null }, tx });
    return closed;
  });
}

/** Open a closed row again as available from a day (only on the latest placement of the number). */
export async function reopenReturn(ctx: StaffContext, input: ReopenReturnInput): Promise<{ cvSubmissionId: string }> {
  staffOnly(ctx);
  const row = await loadRow(input.id);
  if (!row) throw new ActionError("Record not found.", { code: "not_found" });
  const context = await placementContext(row.cvSubmissionId);
  if (!context) throw new ActionError("CV not found.", { code: "not_found" });
  if (context.latest?.id !== row.cvSubmissionId) throw laterPlacement(context.latest);
  assertDates({ situation: "back", availableFrom: input.availableFrom }, context.cv, (field) => STAFF_DATE_MESSAGES[field]);
  return db.transaction(async (tx) => {
    const now = new Date();
    const [opened] = await tx
      .update(workerReturns)
      .set({
        status: "available",
        source: "staff",
        availableFrom: input.availableFrom,
        availableSince: now,
        contractEndsOn: null,
        remindedAt: null,
        outcome: null,
        closedAt: null,
        closedByUserId: null,
        newCvSubmissionId: null,
        updatedByUserId: ctx.user.id,
        updatedAt: now,
      })
      .where(and(eq(workerReturns.id, input.id), eq(workerReturns.status, "closed")))
      .returning({ cvSubmissionId: workerReturns.cvSubmissionId });
    if (!opened) throw new ActionError("Only a closed record can be reopened.", { code: "invalid_state" });
    await audit({ action: "worker_return.reopened", entityType: "worker_return", entityId: input.id, actorType: "staff", actorUserId: ctx.user.id, tx });
    return opened;
  });
}

/**
 * WhatsApp the worker (candidates.manage + candidates.view_contact): reveals the number, logs it and returns the wa.me
 * link with the welcome-back text (first name and placement trade only; the requirements page when it is switched on).
 */
export async function returnWhatsappHref(ctx: StaffContext, id: string): Promise<string> {
  if (!staffCan(ctx, [PERMISSION, "candidates.view_contact"])) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  const [row] = await db
    .select({ cvSubmissionId: workerReturns.cvSubmissionId, code: cvSubmissions.code, name: cvSubmissions.name, phone: cvSubmissions.phone, trade: cvSubmissions.tradeLabel })
    .from(workerReturns)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerReturns.cvSubmissionId))
    .where(eq(workerReturns.id, id))
    .limit(1);
  if (!row) throw new ActionError("Record not found.", { code: "not_found" });
  await logDataAccess({
    actorUserId: ctx.user.id,
    subjectType: "cv_submission",
    subjectId: row.cvSubmissionId,
    dataCategory: "contact",
    accessType: "share",
    reason: "Returning worker: WhatsApp",
    metadata: { code: row.code },
  });
  const requirementsUrl = (await featureOn("site.requirements")) ? absoluteUrl("/requirements") : null;
  // "We placed you abroad as …" names the trade of the placement (the CV), never a trade the worker wants now.
  return whatsappChatHref(row.phone, welcomeBackText(row.name, row.trade, requirementsUrl));
}

// ---------------------------------------------------------------------------
// Daily task
// ---------------------------------------------------------------------------

/** Close open rows nobody touched for a year (outcome expired). Runs while the switch is off. */
async function expireStale(now: Date): Promise<number> {
  const cutoff = staleCutoff(now);
  // The same rule as staleVerdict in SQL, so abroad rows with a contract still running never fill the batch.
  const rows = await db
    .select({ id: workerReturns.id, status: workerReturns.status, updatedAt: workerReturns.updatedAt, contractEndsOn: workerReturns.contractEndsOn })
    .from(workerReturns)
    .where(
      and(
        lte(workerReturns.updatedAt, cutoff.at),
        or(eq(workerReturns.status, "available"), and(eq(workerReturns.status, "abroad"), lte(workerReturns.contractEndsOn, cutoff.day))),
      ),
    )
    .limit(TASK_BATCH);
  let expired = 0;
  for (const r of rows.filter((row) => staleVerdict(row, now))) {
    await db.transaction(async (tx) => {
      const [done] = await tx
        .update(workerReturns)
        .set({ status: "closed", outcome: "expired", closedAt: now, closedByUserId: null, updatedAt: now })
        .where(and(eq(workerReturns.id, r.id), eq(workerReturns.status, r.status), lte(workerReturns.updatedAt, cutoff.at)))
        .returning({ id: workerReturns.id });
      if (!done) return;
      await audit({ action: "worker_return.expired", entityType: "worker_return", entityId: r.id, actorType: "system", metadata: { from: r.status }, tx });
      expired += 1;
    });
  }
  return expired;
}

/** Delete closed rows a year after closing. Runs while the switch is off. */
async function deleteClosed(now: Date): Promise<number> {
  return db.transaction(async (tx) => {
    const removed = await tx
      .delete(workerReturns)
      .where(and(eq(workerReturns.status, "closed"), lte(workerReturns.closedAt, closedRetentionCutoff(now))))
      .returning({ id: workerReturns.id });
    for (const r of removed) await audit({ action: "worker_return.removed", entityType: "worker_return", entityId: r.id, actorType: "system", metadata: { reason: "retention" }, tx });
    return removed.length;
  });
}

/**
 * Contract-end reminders, once per row and recorded date: to the People Portal account whose VERIFIED number equals the
 * CV number (active, not a minor), and one staff digest a day when anything went out. Off while the switch is off or
 * the setting is 0. WhatsApp is never automated: staff message the others from the list.
 */
async function sendReminders(now: Date): Promise<{ reminded: number; withAccount: number }> {
  const days = await remindDaysBefore();
  if (!days) return { reminded: 0, withAccount: 0 };
  const today = officeToday(now);
  const rows = await db
    .select({
      id: workerReturns.id,
      status: workerReturns.status,
      contractEndsOn: workerReturns.contractEndsOn,
      remindedAt: workerReturns.remindedAt,
      trade: cvSubmissions.tradeLabel,
      countryName: countries.name,
      userId: users.id,
      minor: sql<boolean>`coalesce(${candidateIsMinorSql}, false)`,
    })
    .from(workerReturns)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerReturns.cvSubmissionId))
    .leftJoin(countries, eq(countries.code, cvSubmissions.preferredCountryCode))
    .leftJoin(users, and(eq(users.phone, cvSubmissions.phone), isNotNull(users.phoneVerifiedAt), eq(users.status, "active")))
    .leftJoin(candidateProfiles, and(eq(candidateProfiles.userId, users.id), isNull(candidateProfiles.deletedAt)))
    .where(and(eq(workerReturns.status, "abroad"), isNull(workerReturns.remindedAt), between(workerReturns.contractEndsOn, today, addDays(today, days))))
    .limit(TASK_BATCH);
  const seen = new Set<string>();
  const due = rows.filter((r) => {
    if (seen.has(r.id) || !dueForReminder(r, today, days)) return false;
    seen.add(r.id);
    return true;
  });
  if (!due.length) return { reminded: 0, withAccount: 0 };

  return db.transaction(async (tx) => {
    let reminded = 0;
    let withAccount = 0;
    for (const r of due) {
      // Claim the reminder for this date first. updatedAt is kept on purpose (it would otherwise be set by $onUpdate):
      // a reminder is not news from a person, so it must not delay the yearly expiry.
      const [claimed] = await tx
        .update(workerReturns)
        .set({ remindedAt: now, updatedAt: sql`${workerReturns.updatedAt}` })
        .where(and(eq(workerReturns.id, r.id), eq(workerReturns.status, "abroad"), isNull(workerReturns.remindedAt), eq(workerReturns.contractEndsOn, r.contractEndsOn!)))
        .returning({ id: workerReturns.id });
      if (!claimed) continue;
      reminded += 1;
      if (!r.userId || r.minor) continue;
      await notify(
        {
          event: "returning.contract_ending",
          recipients: [{ userId: r.userId }],
          data: { endsOn: shortDate(r.contractEndsOn!), trade: r.trade, countryName: r.countryName },
          link: NEXT_JOB_PATH,
          dedupeKey: `returning.contract_ending:${r.id}:${r.contractEndsOn}`,
        },
        { tx },
      );
      withAccount += 1;
    }
    if (reminded) {
      await notifyStaff(
        {
          event: "returning.contracts_ending",
          permission: PERMISSION,
          data: { count: reminded, days, withAccount, forStaff: true },
          link: `${RETURNING_PATH}?tab=coming`,
          channels: ["in_app"],
          dedupeKey: `returning.contracts_ending:${today}`,
        },
        { tx },
      );
    }
    return { reminded, withAccount };
  });
}

export type DailySummary = { reminded: number; expired: number; deleted: number };

/** returning_workers.daily: retention first (it runs while the switch is off), then the reminders (switch on only). */
export async function runReturningWorkersDaily(now: Date = new Date()): Promise<DailySummary> {
  const expired = await expireStale(now);
  const deleted = await deleteClosed(now);
  const { reminded } = (await returningWorkersOn()) ? await sendReminders(now) : { reminded: 0 };
  return { reminded, expired, deleted };
}
