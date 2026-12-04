import "server-only";

import { and, count, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db, type DbOrTx } from "@/db";
import { countries, cvSubmissions, organizations, users, workerCheckins, workerContractChecks } from "@/db/schema";
import type { ContractCheckAnswer, ContractCheckOutcome, ContractCheckSource, ContractCheckStatus } from "@/db/schema/contract-checks";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import { ActionError } from "@/lib/actions";
import { maskPhone } from "@/lib/format";
import { rateLimit } from "@/lib/rate-limit";
import { audit, logDataAccess } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import type { SessionUser } from "@/modules/identity/session";
import { notifyStaff } from "@/modules/notifications";
import { notifyBusinessInbox } from "@/modules/operations/business-inbox";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { CONTRACT_ANSWER_WORDS, CONTRACT_PROBLEMS_PATH, decideStaffAnswer, decideWorkerAnswer, isContractProblem, sourceText, statusForAnswer, type ContractSummary } from "./rules";

/**
 * Contract check after arrival. Each safety check-in (and the People Portal home) asks "Is your job and pay the same as
 * your contract?" until the worker answers: one row per placement (CV), created by the first answer. "No" and
 * "Not sure" open an item and alert staff (in-app to candidates.manage plus the business inbox); staff close it with an
 * outcome and a note. The worker's comment is staff-only: it never goes into notifications, audit metadata or logs.
 */

const PERMISSION = "candidates.manage" as const;
const CHECKIN_CODE = /^[0-9A-Z]{12}$/;

function staffOnly(ctx: StaffContext): void {
  if (!staffCan(ctx, PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

const notFound = () => new ActionError("This link does not work. Please message us on WhatsApp.", { code: "not_found" });

/** The question needs safety check-ins as well as its own switch. */
export async function contractChecksOn(): Promise<boolean> {
  const on = await enabledFeatures();
  return on.has("ops.worker_checkins") && on.has("ops.contract_checks");
}

/** Same rule as the People Portal: a phone number links a CV only once the account has verified it. */
function verifiedPhone(user: Pick<SessionUser, "phone" | "phoneVerifiedAt">): string | null {
  return user.phone && user.phoneVerifiedAt ? user.phone : null;
}

/**
 * The CV has had a check-in. The outer table is named in plain SQL on purpose: in a single-table select list Drizzle
 * writes a column without its table, and a bare "id" would then mean worker_checkins.id.
 */
const hasCheckinSql = sql<boolean>`exists (select 1 from worker_checkins c where c.cv_submission_id = cv_submissions.id)`;

export type ContractAnswerInput = { answer: ContractCheckAnswer; comment?: string | null };

type SaveInput = {
  cvSubmissionId: string;
  organizationId: string | null;
  answer: ContractCheckAnswer;
  comment: string | null;
  source: ContractCheckSource;
  checkinId: string | null;
  answeredByUserId: string | null;
};

/**
 * Save an answer in one transaction. The first answer is inserted (on conflict do nothing, so two answers at once
 * cannot both insert); otherwise the row is locked and the decide* rule says whether a "no" / "not sure" replaces a
 * "yes". When a worker's answer makes the row open, staff are alerted in the same transaction (at most once per row).
 */
async function saveAnswer(input: SaveInput): Promise<{ problem: boolean }> {
  const problem = isContractProblem(input.answer);
  const status = statusForAnswer(input.answer);
  const actor = input.source === "checkin" ? { actorType: "anonymous" as const, actorUserId: null } : { actorType: input.source === "staff" ? ("staff" as const) : ("user" as const), actorUserId: input.answeredByUserId };
  return db.transaction(async (tx) => {
    const now = new Date();
    const answer = { answer: input.answer, comment: input.comment, source: input.source, checkinId: input.checkinId, answeredByUserId: input.answeredByUserId, answeredAt: now };
    const [inserted] = await tx
      .insert(workerContractChecks)
      .values({ cvSubmissionId: input.cvSubmissionId, organizationId: input.organizationId, ...answer, status })
      .onConflictDoNothing({ target: workerContractChecks.cvSubmissionId })
      .returning({ id: workerContractChecks.id });
    let rowId = inserted?.id;
    let escalated = false;
    if (!rowId) {
      const [existing] = await tx
        .select({ id: workerContractChecks.id, status: workerContractChecks.status, organizationId: workerContractChecks.organizationId })
        .from(workerContractChecks)
        .where(eq(workerContractChecks.cvSubmissionId, input.cvSubmissionId))
        .for("update")
        .limit(1);
      if (!existing) throw new Error("contract check row vanished after a conflict");
      const decision = input.source === "staff" ? decideStaffAnswer(existing.status, input.answer) : decideWorkerAnswer(existing.status, input.answer);
      if (decision === "already_answered") throw new ActionError("This worker's answer is already recorded. Use the open item to record what you found.", { code: "already_answered" });
      if (decision !== "escalate") return { problem };
      await tx
        .update(workerContractChecks)
        .set({ ...answer, organizationId: input.organizationId ?? existing.organizationId, status: "open", updatedAt: now })
        .where(and(eq(workerContractChecks.id, existing.id), eq(workerContractChecks.status, "ok")));
      rowId = existing.id;
      escalated = true;
    }
    await audit({ action: "contract_check.answered", entityType: "worker_contract_check", entityId: rowId, ...actor, metadata: { answer: input.answer, source: input.source, escalated }, tx });
    // Staff who record a problem from a call already know about it.
    if (status === "open" && input.source !== "staff") await alertStaff(tx, rowId, input);
    return { problem };
  });
}

/** In-app alert to candidates.manage staff and the business inbox copy. Names and codes only: no comment, no phone. */
async function alertStaff(tx: DbOrTx, rowId: string, input: SaveInput): Promise<void> {
  const [cv] = await tx
    .select({ code: cvSubmissions.code, name: cvSubmissions.name, trade: cvSubmissions.tradeLabel, countryName: countries.name })
    .from(cvSubmissions)
    .leftJoin(countries, eq(countries.code, cvSubmissions.preferredCountryCode))
    .where(eq(cvSubmissions.id, input.cvSubmissionId))
    .limit(1);
  const [org] = input.organizationId ? await tx.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, input.organizationId)).limit(1) : [];
  const [checkin] = input.checkinId ? await tx.select({ dayMark: workerCheckins.dayMark }).from(workerCheckins).where(eq(workerCheckins.id, input.checkinId)).limit(1) : [];
  const data = {
    code: cv?.code ?? null,
    name: cv?.name ?? null,
    trade: cv?.trade ?? null,
    employer: org?.name ?? null,
    countryName: cv?.countryName ?? null,
    answer: CONTRACT_ANSWER_WORDS[input.answer],
    via: sourceText(input.source, checkin?.dayMark),
  };
  await notifyStaff(
    { event: "checkin.contract_problem", permission: PERMISSION, data: { ...data, forStaff: true }, link: CONTRACT_PROBLEMS_PATH, channels: ["in_app"], dedupeKey: `checkin.contract_problem:${rowId}` },
    { tx },
  );
  await notifyBusinessInbox({ event: "checkin.contract_problem", data, link: CONTRACT_PROBLEMS_PATH }, tx);
}

// ---------------------------------------------------------------------------
// Workers
// ---------------------------------------------------------------------------

/** True when the check-in page should ask the question: switches on, the CV is Departed and has no answer yet. */
export async function contractQuestionDue(checkinCode: string): Promise<boolean> {
  if (!CHECKIN_CODE.test(checkinCode) || !(await contractChecksOn())) return false;
  const [row] = await db
    .select({ id: cvSubmissions.id })
    .from(workerCheckins)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .leftJoin(workerContractChecks, eq(workerContractChecks.cvSubmissionId, cvSubmissions.id))
    .where(and(eq(workerCheckins.code, checkinCode), eq(cvSubmissions.status, "departed"), isNull(workerContractChecks.id)))
    .limit(1);
  return Boolean(row);
}

/**
 * The answer sent with a check-in. The CV and check-in come from the private code (never from the client). Writes
 * nothing while a switch is off, so the check-in itself still goes through.
 */
export async function answerContractCheckByCheckin(code: string, input: ContractAnswerInput, meta: { ipHash: string | null }): Promise<{ problem: boolean }> {
  if (!(await contractChecksOn())) return { problem: false };
  if (!(await rateLimit(`contract-check:${meta.ipHash ?? "unknown"}`, 20, 3600)).allowed) throw new ActionError("Too many tries. Please message us on WhatsApp.", { code: "rate_limited" });
  if (!CHECKIN_CODE.test(code)) throw notFound();
  const [row] = await db
    .select({ checkinId: workerCheckins.id, cvSubmissionId: cvSubmissions.id, organizationId: cvSubmissions.placedOrganizationId })
    .from(workerCheckins)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .where(eq(workerCheckins.code, code))
    .limit(1);
  if (!row) throw notFound();
  return saveAnswer({ ...row, answer: input.answer, comment: input.comment?.trim() || null, source: "checkin", answeredByUserId: null });
}

export type ContractCheckState = {
  /** A departed CV with a check-in and no answer yet: ask the question. */
  due: { cvSubmissionId: string; code: string; trade: string } | null;
  /** The worker reported a problem that staff have not closed yet. */
  open: { code: string; trade: string } | null;
};

/** People Portal home: departed CVs with the account's VERIFIED phone that already had a check-in, latest first. */
export async function contractCheckStateForUser(user: Pick<SessionUser, "phone" | "phoneVerifiedAt">): Promise<ContractCheckState> {
  const none: ContractCheckState = { due: null, open: null };
  const phone = verifiedPhone(user);
  if (!phone || !(await contractChecksOn())) return none;
  const rows = await db
    .select({ cvSubmissionId: cvSubmissions.id, code: cvSubmissions.code, trade: cvSubmissions.tradeLabel, status: workerContractChecks.status })
    .from(cvSubmissions)
    .leftJoin(workerContractChecks, eq(workerContractChecks.cvSubmissionId, cvSubmissions.id))
    .where(and(eq(cvSubmissions.phone, phone), eq(cvSubmissions.status, "departed"), hasCheckinSql))
    .orderBy(desc(sql`coalesce(${cvSubmissions.statusChangedAt}, ${cvSubmissions.createdAt})`), desc(cvSubmissions.id))
    .limit(10);
  const due = rows.find((r) => r.status === null);
  const open = rows.find((r) => r.status === "open");
  return { due: due ? { cvSubmissionId: due.cvSubmissionId, code: due.code, trade: due.trade } : null, open: open ? { code: open.code, trade: open.trade } : null };
}

/** The worker answers on the People Portal, only for a CV with their verified phone that has had a check-in. */
export async function answerContractCheckAsWorker(user: SessionUser, cvSubmissionId: string, input: ContractAnswerInput): Promise<{ problem: boolean }> {
  const phone = verifiedPhone(user);
  if (!phone) throw notFound();
  if (!(await rateLimit(`contract-check:user:${user.id}`, 10, 3600)).allowed) throw new ActionError("Too many tries. Please message us on WhatsApp.", { code: "rate_limited" });
  const [cv] = await db
    .select({ id: cvSubmissions.id, organizationId: cvSubmissions.placedOrganizationId, hasCheckin: hasCheckinSql })
    .from(cvSubmissions)
    .where(and(eq(cvSubmissions.id, cvSubmissionId), eq(cvSubmissions.phone, phone)))
    .limit(1);
  // Another person's CV looks exactly like a missing one.
  if (!cv) throw notFound();
  if (!cv.hasCheckin) throw new ActionError("This question is not open yet.", { code: "invalid_state" });
  return saveAnswer({ cvSubmissionId: cv.id, organizationId: cv.organizationId, answer: input.answer, comment: input.comment?.trim() || null, source: "portal", checkinId: null, answeredByUserId: user.id });
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

/** Staff record what the worker said on a call or on WhatsApp (no alert: staff already know). */
export async function recordContractAnswer(ctx: StaffContext, cvSubmissionId: string, input: ContractAnswerInput): Promise<void> {
  staffOnly(ctx);
  const [cv] = await db
    .select({ id: cvSubmissions.id, status: cvSubmissions.status, organizationId: cvSubmissions.placedOrganizationId, existing: workerContractChecks.id })
    .from(cvSubmissions)
    .leftJoin(workerContractChecks, eq(workerContractChecks.cvSubmissionId, cvSubmissions.id))
    .where(eq(cvSubmissions.id, cvSubmissionId))
    .limit(1);
  if (!cv) throw new ActionError("CV not found.", { code: "not_found" });
  if (!cv.existing && cv.status !== "departed") throw new ActionError("Only a worker who has travelled (CV stage Departed) is asked about the contract.", { code: "invalid_state" });
  await saveAnswer({ cvSubmissionId: cv.id, organizationId: cv.organizationId, answer: input.answer, comment: input.comment?.trim() || null, source: "staff", checkinId: null, answeredByUserId: ctx.user.id });
}

export type ContractProblemItem = {
  id: string;
  cvSubmissionId: string;
  cvCode: string;
  name: string;
  /** Full number only for staff with candidates.view_contact (shown in the queue, which logs the view). */
  phone: string | null;
  phoneMasked: string;
  trade: string;
  /** Employer or agency when the worker answered (kept if the CV changes later). */
  organizationId: string | null;
  employer: string | null;
  country: string | null;
  answer: ContractCheckAnswer;
  comment: string | null;
  source: ContractCheckSource;
  /** Day of the check-in the answer came with (source "checkin"). */
  dayMark: number | null;
  answeredAt: Date;
  status: ContractCheckStatus;
  outcome: ContractCheckOutcome | null;
  staffNote: string | null;
  resolvedAt: Date | null;
  resolvedByName: string | null;
};

const resolver = alias(users, "contract_check_resolver");

async function loadItems(where: SQL, orderBy: SQL[], limit: number, opts: { canContact: boolean }): Promise<ContractProblemItem[]> {
  const rows = await db
    .select({
      id: workerContractChecks.id,
      cvSubmissionId: workerContractChecks.cvSubmissionId,
      cvCode: cvSubmissions.code,
      name: cvSubmissions.name,
      phone: cvSubmissions.phone,
      trade: cvSubmissions.tradeLabel,
      organizationId: workerContractChecks.organizationId,
      employer: organizations.name,
      country: countries.name,
      answer: workerContractChecks.answer,
      comment: workerContractChecks.comment,
      source: workerContractChecks.source,
      dayMark: workerCheckins.dayMark,
      answeredAt: workerContractChecks.answeredAt,
      status: workerContractChecks.status,
      outcome: workerContractChecks.outcome,
      staffNote: workerContractChecks.staffNote,
      resolvedAt: workerContractChecks.resolvedAt,
      resolvedByName: resolver.displayName,
    })
    .from(workerContractChecks)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerContractChecks.cvSubmissionId))
    .leftJoin(organizations, eq(organizations.id, workerContractChecks.organizationId))
    .leftJoin(countries, eq(countries.code, cvSubmissions.preferredCountryCode))
    .leftJoin(workerCheckins, eq(workerCheckins.id, workerContractChecks.checkinId))
    .leftJoin(resolver, eq(resolver.id, workerContractChecks.resolvedByUserId))
    .where(where)
    .orderBy(...orderBy)
    .limit(limit);
  return rows.map((r) => ({ ...r, phone: opts.canContact ? r.phone : null, phoneMasked: maskPhone(r.phone) }));
}

/**
 * The Contract problems queue: open items newest first, or the latest resolved ones. Phone numbers are full only for
 * staff with candidates.view_contact, and each such view is logged.
 */
export async function listContractProblems(ctx: StaffContext, show: "open" | "resolved"): Promise<ContractProblemItem[]> {
  staffOnly(ctx);
  const canContact = staffCan(ctx, "candidates.view_contact");
  const items =
    show === "open"
      ? await loadItems(eq(workerContractChecks.status, "open"), [desc(workerContractChecks.answeredAt)], 300, { canContact })
      : await loadItems(eq(workerContractChecks.status, "resolved"), [desc(workerContractChecks.resolvedAt)], 100, { canContact });
  if (canContact && items.length) {
    await logDataAccess({
      actorUserId: ctx.user.id,
      subjectType: "cv_submission",
      subjectId: "list",
      dataCategory: "contact",
      accessType: "view",
      reason: "Contract problems queue (phone numbers shown to contact workers)",
      metadata: { codes: items.map((i) => i.cvCode) },
    });
  }
  return items;
}

export async function countOpenContractChecks(ctx: StaffContext): Promise<number> {
  staffOnly(ctx);
  const [row] = await db.select({ n: count() }).from(workerContractChecks).where(eq(workerContractChecks.status, "open"));
  return row?.n ?? 0;
}

/** Answer and status per CV, for the badges on the Worker check-ins list. */
export async function contractSummariesForCvs(ctx: StaffContext, cvIds: readonly string[]): Promise<Map<string, ContractSummary>> {
  staffOnly(ctx);
  const ids = [...new Set(cvIds)];
  if (!ids.length) return new Map();
  const rows = await db
    .select({ cvSubmissionId: workerContractChecks.cvSubmissionId, answer: workerContractChecks.answer, status: workerContractChecks.status })
    .from(workerContractChecks)
    .where(inArray(workerContractChecks.cvSubmissionId, ids));
  return new Map(rows.map((r) => [r.cvSubmissionId, { answer: r.answer, status: r.status }]));
}

export type CvContractCheck = {
  cv: { status: CvSubmissionStatus; organizationId: string | null; organizationName: string | null };
  hasCheckin: boolean;
  check: ContractProblemItem | null;
};

/** Everything the CV page card needs; null when the CV does not exist. */
export async function contractCheckForCv(ctx: StaffContext, cvSubmissionId: string): Promise<CvContractCheck | null> {
  staffOnly(ctx);
  const [cv] = await db
    .select({ status: cvSubmissions.status, organizationId: cvSubmissions.placedOrganizationId, organizationName: organizations.name, hasCheckin: hasCheckinSql })
    .from(cvSubmissions)
    .leftJoin(organizations, eq(organizations.id, cvSubmissions.placedOrganizationId))
    .where(eq(cvSubmissions.id, cvSubmissionId))
    .limit(1);
  if (!cv) return null;
  // The card never shows the number (the CV page shows and logs it under its own permission).
  const [check] = await loadItems(eq(workerContractChecks.cvSubmissionId, cvSubmissionId), [], 1, { canContact: false });
  return { cv: { status: cv.status, organizationId: cv.organizationId, organizationName: cv.organizationName }, hasCheckin: Boolean(cv.hasCheckin), check: check ?? null };
}

/** Close an open item with what staff found (once: a second resolve is refused). */
export async function resolveContractCheck(ctx: StaffContext, id: string, input: { outcome: ContractCheckOutcome; note: string }): Promise<{ cvSubmissionId: string }> {
  staffOnly(ctx);
  return db.transaction(async (tx) => {
    const now = new Date();
    const [row] = await tx
      .update(workerContractChecks)
      .set({ status: "resolved", outcome: input.outcome, staffNote: input.note.trim(), resolvedAt: now, resolvedByUserId: ctx.user.id, updatedAt: now })
      .where(and(eq(workerContractChecks.id, id), eq(workerContractChecks.status, "open")))
      .returning({ cvSubmissionId: workerContractChecks.cvSubmissionId });
    if (!row) throw new ActionError("Only an open contract problem can be resolved.", { code: "invalid_state" });
    await audit({ action: "contract_check.resolved", entityType: "worker_contract_check", entityId: id, actorUserId: ctx.user.id, actorType: "staff", metadata: { outcome: input.outcome }, tx });
    return row;
  });
}
