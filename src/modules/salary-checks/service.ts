import "server-only";

import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, lte, ne, sql } from "drizzle-orm";

import { verifiedPhone } from "@/app/talent/_lib/dashboard-queries";
import type { SalaryAnswerResult } from "@/components/salary-checks/labels";
import { db, type DbOrTx } from "@/db";
import { candidateProfiles, countries, cvSubmissions, organizations, users, workerCheckins, workerSalaryChecks } from "@/db/schema";
import type { SalaryCheckAnswer, SalaryCheckOutcome, SalaryCheckSource } from "@/db/schema/salary-checks";
import { isLocale, type Locale } from "@/i18n/config";
import { ActionError } from "@/lib/actions";
import { absoluteUrl } from "@/lib/env";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { audit, logDataAccess } from "@/modules/audit";
import { candidateIsMinorSql } from "@/modules/candidates/minor-sql";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import type { SessionUser } from "@/modules/identity/session";
import { notify, notifyStaff } from "@/modules/notifications";
import { notifyBusinessInbox } from "@/modules/operations/business-inbox";
import { whatsappChatHref } from "@/modules/operations/cv-matching";
import { whatsappOptedOut } from "@/modules/whatsapp-batches/opt-outs";

import { hasCheckinSql, latestPlacementSql, officeDay, salaryCheckSettings, salaryChecksOn, staffOnly } from "./queries";
import {
  addMonths,
  askMonthFor,
  CV_HISTORY_LIMIT,
  decideStaffAnswer,
  monthLabel,
  PORTAL_SALARY_ANCHOR,
  problemStreak,
  retentionMonth,
  SALARY_ANSWER_WORDS,
  SALARY_SOURCE_LABELS,
  salaryCheckText,
  salaryLinkPath,
  salaryMonthDue,
  salaryTabHref,
  statusForAnswer,
  TASK_BATCH,
  toMonthParam,
  unansweredCutoff,
} from "./rules";

/**
 * Monthly salary check: server-only writes and the daily task. One row per placement (CV) and salary month, made
 * "waiting" by the task. A worker's answer is a conditional update of the waiting row (first answer wins; a double
 * submit or a race changes nothing); late, not paid and paid less make the row "open" and alert staff in the same
 * transaction. Staff answers from a call never alert. Resolving is a conditional update (status = open), so it happens
 * once. The worker's comment and the staff note never go into notifications, audit metadata or logs.
 */

const PERMISSION = "candidates.manage" as const;
const CHECKIN_CODE = /^[0-9A-Z]{12}$/;
const DAY_MS = 86_400_000;

const notFound = () => new ActionError("This link does not work. Please message us on WhatsApp.", { code: "not_found" });
const tooMany = () => new ActionError("Too many tries. Please message us on WhatsApp.", { code: "rate_limited" });

async function assertOn(): Promise<void> {
  if (!(await salaryChecksOn())) throw new ActionError("This service is switched off at the moment. Please message us on WhatsApp.", { code: "feature_off" });
}

async function assertAllowed(key: string, limit: number): Promise<void> {
  if (!(await rateLimit(key, limit, 3600)).allowed) throw tooMany();
}

// ---------------------------------------------------------------------------
// Worker answers
// ---------------------------------------------------------------------------

type WorkerAnswer = {
  cvSubmissionId: string;
  /** The CV's "supplied to" organisation now: refreshes the row while it waits (kept when the CV has none). */
  organizationId: string | null;
  month: string;
  answer: SalaryCheckAnswer;
  comment: string | null;
  source: Exclude<SalaryCheckSource, "staff">;
  locale: Locale | null;
  answeredByUserId: string | null;
};

/**
 * Save a worker's answer for a waiting month in one transaction: the conditional update makes the first answer win.
 * A month already answered is reported back ("already"); a month that was never asked or closed unanswered looks
 * like a broken link. A problem alerts staff in the same transaction (a row becomes open once, so at most once).
 */
async function saveWorkerAnswer(input: WorkerAnswer): Promise<SalaryAnswerResult> {
  const status = statusForAnswer(input.answer);
  return db.transaction(async (tx) => {
    const now = new Date();
    const [row] = await tx
      .update(workerSalaryChecks)
      .set({
        status,
        answer: input.answer,
        comment: input.comment,
        source: input.source,
        locale: input.locale,
        answeredByUserId: input.answeredByUserId,
        answeredAt: now,
        ...(input.organizationId ? { organizationId: input.organizationId } : {}),
        updatedAt: now,
      })
      .where(and(eq(workerSalaryChecks.cvSubmissionId, input.cvSubmissionId), eq(workerSalaryChecks.salaryMonth, input.month), eq(workerSalaryChecks.status, "waiting")))
      .returning({ id: workerSalaryChecks.id, organizationId: workerSalaryChecks.organizationId });
    if (!row) {
      const [existing] = await tx
        .select({ answer: workerSalaryChecks.answer })
        .from(workerSalaryChecks)
        .where(and(eq(workerSalaryChecks.cvSubmissionId, input.cvSubmissionId), eq(workerSalaryChecks.salaryMonth, input.month)))
        .limit(1);
      if (existing?.answer) return { result: "already" };
      throw notFound();
    }
    const actor = input.source === "checkin" ? { actorType: "anonymous" as const, actorUserId: null } : { actorType: "user" as const, actorUserId: input.answeredByUserId };
    await audit({ action: "salary_check.answered", entityType: "worker_salary_check", entityId: row.id, ...actor, metadata: { answer: input.answer, source: input.source, escalated: false }, tx });
    if (status === "open") await alertStaff(tx, { rowId: row.id, cvSubmissionId: input.cvSubmissionId, organizationId: row.organizationId, month: input.month, answer: input.answer, source: input.source });
    return { result: status === "open" ? "problem" : "ok" };
  });
}

/**
 * In-app alert to candidates.manage staff and the business inbox copy: names, codes, the month and the answer words
 * only (never the comment or the phone). "N months in a row" is added from the second problem month in a row.
 */
async function alertStaff(tx: DbOrTx, a: { rowId: string; cvSubmissionId: string; organizationId: string | null; month: string; answer: SalaryCheckAnswer; source: Exclude<SalaryCheckSource, "staff"> }): Promise<void> {
  const [cv] = await tx
    .select({ code: cvSubmissions.code, name: cvSubmissions.name, trade: cvSubmissions.tradeLabel, countryName: countries.name })
    .from(cvSubmissions)
    .leftJoin(countries, eq(countries.code, cvSubmissions.preferredCountryCode))
    .where(eq(cvSubmissions.id, a.cvSubmissionId))
    .limit(1);
  const [org] = a.organizationId ? await tx.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, a.organizationId)).limit(1) : [];
  const history = await tx
    .select({ month: workerSalaryChecks.salaryMonth, answer: workerSalaryChecks.answer, outcome: workerSalaryChecks.outcome })
    .from(workerSalaryChecks)
    .where(and(eq(workerSalaryChecks.cvSubmissionId, a.cvSubmissionId), lte(workerSalaryChecks.salaryMonth, a.month)))
    .orderBy(desc(workerSalaryChecks.salaryMonth))
    .limit(CV_HISTORY_LIMIT);
  const streak = problemStreak(history, a.month);
  const data = {
    code: cv?.code ?? null,
    name: cv?.name ?? null,
    trade: cv?.trade ?? null,
    employer: org?.name ?? null,
    countryName: cv?.countryName ?? null,
    month: monthLabel(a.month, "en"),
    answer: SALARY_ANSWER_WORDS[a.answer],
    via: SALARY_SOURCE_LABELS[a.source],
    streak: streak >= 2 ? streak : null,
  };
  const link = salaryTabHref("problems");
  await notifyStaff({ event: "salary.problem", permission: PERMISSION, data: { ...data, forStaff: true }, link, channels: ["in_app"], dedupeKey: `salary.problem:${a.rowId}` }, { tx });
  await notifyBusinessInbox({ event: "salary.problem", data, link }, tx);
}

export type SalaryAnswerInput = { month: string; answer: SalaryCheckAnswer; comment?: string | null };

/**
 * The answer from the private salary page. The CV comes from the check-in code (never from the client), and only a
 * month waiting for that CV is accepted. Rate limits: 20 an hour per network, 10 an hour per link.
 */
export async function answerSalaryCheckByLink(code: string, input: SalaryAnswerInput & { lang?: Locale | null }, meta: { ipHash: string | null }): Promise<SalaryAnswerResult> {
  await assertOn();
  await assertAllowed(`salary-check:${meta.ipHash ?? "unknown"}`, 20);
  if (!CHECKIN_CODE.test(code)) throw notFound();
  await assertAllowed(`salary-check:link:${code}`, 10);
  const [cv] = await db
    .select({ id: cvSubmissions.id, organizationId: cvSubmissions.placedOrganizationId })
    .from(workerCheckins)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .where(eq(workerCheckins.code, code))
    .limit(1);
  if (!cv) throw notFound();
  return saveWorkerAnswer({
    cvSubmissionId: cv.id,
    organizationId: cv.organizationId,
    month: input.month,
    answer: input.answer,
    comment: input.comment?.trim() || null,
    source: "checkin",
    locale: input.lang ?? null,
    answeredByUserId: null,
  });
}

/**
 * The answer from the People Portal home, only for a CV whose phone is the account's VERIFIED phone (another
 * person's CV looks exactly like a missing one). Minors are refused by the action. Rate limit: 10 an hour per account.
 */
export async function answerSalaryCheckAsWorker(user: SessionUser, input: SalaryAnswerInput & { cvSubmissionId: string }, locale: Locale): Promise<SalaryAnswerResult> {
  await assertOn();
  const phone = verifiedPhone(user);
  if (!phone) throw notFound();
  await assertAllowed(`salary-check:user:${user.id}`, 10);
  const [cv] = await db
    .select({ id: cvSubmissions.id, organizationId: cvSubmissions.placedOrganizationId })
    .from(cvSubmissions)
    .where(and(eq(cvSubmissions.id, input.cvSubmissionId), eq(cvSubmissions.phone, phone)))
    .limit(1);
  if (!cv) throw notFound();
  return saveWorkerAnswer({
    cvSubmissionId: cv.id,
    organizationId: cv.organizationId,
    month: input.month,
    answer: input.answer,
    comment: input.comment?.trim() || null,
    source: "portal",
    locale,
    answeredByUserId: user.id,
  });
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

/**
 * Staff record what the worker said on a call or on WhatsApp: a waiting or unanswered month takes the answer, an
 * on-time month can become a problem. No alert (staff already know). The worker's own words are kept when staff
 * leave the comment empty.
 */
export async function recordSalaryAnswer(ctx: StaffContext, input: { id: string; answer: SalaryCheckAnswer; comment?: string | null }): Promise<{ cvSubmissionId: string }> {
  staffOnly(ctx);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ status: workerSalaryChecks.status, comment: workerSalaryChecks.comment, cvSubmissionId: workerSalaryChecks.cvSubmissionId })
      .from(workerSalaryChecks)
      .where(eq(workerSalaryChecks.id, input.id))
      .for("update")
      .limit(1);
    if (!row) throw new ActionError("Salary check not found.", { code: "not_found" });
    const decision = decideStaffAnswer(row.status, input.answer);
    if (decision === "already_answered") throw new ActionError("This month is already answered. Use the open item to record what you found.", { code: "already_answered" });
    const now = new Date();
    const [saved] = await tx
      .update(workerSalaryChecks)
      .set({ status: statusForAnswer(input.answer), answer: input.answer, comment: input.comment?.trim() || row.comment, source: "staff", answeredByUserId: ctx.user.id, answeredAt: now, updatedAt: now })
      .where(and(eq(workerSalaryChecks.id, input.id), decision === "set" ? inArray(workerSalaryChecks.status, ["waiting", "no_answer"]) : eq(workerSalaryChecks.status, "ok")))
      .returning({ cvSubmissionId: workerSalaryChecks.cvSubmissionId });
    if (!saved) throw new ActionError("This month changed in the meantime. Reload the page and try again.", { code: "invalid_state" });
    await audit({ action: "salary_check.answered", entityType: "worker_salary_check", entityId: input.id, actorType: "staff", actorUserId: ctx.user.id, metadata: { answer: input.answer, source: "staff", escalated: decision === "escalate" }, tx });
    return saved;
  });
}

/** Close an open item with what staff found (once: a second resolve is refused). */
export async function resolveSalaryCheck(ctx: StaffContext, input: { id: string; outcome: SalaryCheckOutcome; note: string }): Promise<{ cvSubmissionId: string }> {
  staffOnly(ctx);
  return db.transaction(async (tx) => {
    const now = new Date();
    const [row] = await tx
      .update(workerSalaryChecks)
      .set({ status: "resolved", outcome: input.outcome, staffNote: input.note.trim(), resolvedAt: now, resolvedByUserId: ctx.user.id, updatedAt: now })
      .where(and(eq(workerSalaryChecks.id, input.id), eq(workerSalaryChecks.status, "open")))
      .returning({ cvSubmissionId: workerSalaryChecks.cvSubmissionId });
    if (!row) throw new ActionError("Only an open salary problem can be resolved.", { code: "invalid_state" });
    await audit({ action: "salary_check.resolved", entityType: "worker_salary_check", entityId: input.id, actorType: "staff", actorUserId: ctx.user.id, metadata: { outcome: input.outcome }, tx });
    return row;
  });
}

/**
 * "Send on WhatsApp" (candidates.manage + candidates.view_contact): marks the waiting month sent, logs the phone reveal
 * and returns the wa.me link. The message names the first name and the month only and ends with the private link of
 * the CV's latest check-in, in the language the worker last answered in.
 */
export async function salaryCheckWhatsappHref(ctx: StaffContext, id: string): Promise<string> {
  if (!staffCan(ctx, [PERMISSION, "candidates.view_contact"])) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  const [row] = await db
    .select({ status: workerSalaryChecks.status, month: workerSalaryChecks.salaryMonth, cvSubmissionId: cvSubmissions.id, cvCode: cvSubmissions.code, name: cvSubmissions.name, phone: cvSubmissions.phone })
    .from(workerSalaryChecks)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerSalaryChecks.cvSubmissionId))
    .where(eq(workerSalaryChecks.id, id))
    .limit(1);
  if (!row) throw new ActionError("Salary check not found.", { code: "not_found" });
  if (row.status !== "waiting") throw new ActionError("This month is already answered or closed.", { code: "invalid_state" });
  if (await whatsappOptedOut(row.phone, "update")) throw new ActionError("This number opted out of WhatsApp messages. Contact the worker another way.", { code: "forbidden" });
  const [checkin] = await db
    .select({ code: workerCheckins.code })
    .from(workerCheckins)
    .where(eq(workerCheckins.cvSubmissionId, row.cvSubmissionId))
    .orderBy(desc(workerCheckins.createdAt), desc(workerCheckins.dayMark))
    .limit(1);
  if (!checkin) throw new ActionError("This worker has no check-in link yet.", { code: "invalid_state" });
  const [last] = await db
    .select({ locale: workerSalaryChecks.locale })
    .from(workerSalaryChecks)
    .where(and(eq(workerSalaryChecks.cvSubmissionId, row.cvSubmissionId), isNotNull(workerSalaryChecks.locale)))
    .orderBy(desc(workerSalaryChecks.answeredAt))
    .limit(1);
  const lang = isLocale(last?.locale) ? last.locale : null;
  const now = new Date();
  await db
    .update(workerSalaryChecks)
    .set({ sentAt: now, updatedAt: now })
    .where(and(eq(workerSalaryChecks.id, id), eq(workerSalaryChecks.status, "waiting")));
  await logDataAccess({
    actorUserId: ctx.user.id,
    subjectType: "cv_submission",
    subjectId: row.cvSubmissionId,
    dataCategory: "contact",
    accessType: "share",
    reason: "Salary check: WhatsApp",
    metadata: { code: row.cvCode, month: toMonthParam(row.month) },
  });
  return whatsappChatHref(row.phone, salaryCheckText(row.name, monthLabel(row.month, "en"), absoluteUrl(salaryLinkPath(checkin.code, lang))));
}

// ---------------------------------------------------------------------------
// Daily task
// ---------------------------------------------------------------------------

/** Waiting months asked more than ANSWER_DAYS ago close as "no answer". Runs while switched off too. */
async function closeUnanswered(now: Date): Promise<number> {
  const closed = await db
    .update(workerSalaryChecks)
    .set({ status: "no_answer", updatedAt: now })
    .where(and(eq(workerSalaryChecks.status, "waiting"), lte(workerSalaryChecks.createdAt, unansweredCutoff(now))))
    .returning({ id: workerSalaryChecks.id });
  return closed.length;
}

/** Rows are deleted KEEP_MONTHS after their salary month, unless still open. Runs while switched off too. */
async function deleteOld(now: Date): Promise<number> {
  const removed = await db
    .delete(workerSalaryChecks)
    .where(and(lt(workerSalaryChecks.salaryMonth, retentionMonth(officeDay(now))), ne(workerSalaryChecks.status, "open")))
    .returning({ id: workerSalaryChecks.id });
  return removed.length;
}

type AskCandidate = { id: string; phone: string; organizationId: string | null; departedAt: Date | string };

/**
 * One batch of placements to ask about `month`, after `cursor` (CV id order): Departed, with a check-in, the latest
 * Departed CV of the phone, not back (no return available or closed, no contract end before the month), not asked yet,
 * and travelled in the coarse window. The exact first-month and max-months rule is applied by the caller.
 */
async function askCandidates(month: string, maxMonths: number, cursor: string | null): Promise<AskCandidate[]> {
  // One day of slack each side: departure days are counted in the office time zone, the window in UTC.
  const from = new Date(Date.parse(`${addMonths(month, -maxMonths - 1)}T00:00:00Z`) - DAY_MS);
  const until = new Date(Date.parse(`${addMonths(month, 1)}T00:00:00Z`) + DAY_MS);
  const departedAt = sql<Date | string>`coalesce(${cvSubmissions.statusChangedAt}, ${cvSubmissions.createdAt})`;
  return db
    .select({ id: cvSubmissions.id, phone: cvSubmissions.phone, organizationId: cvSubmissions.placedOrganizationId, departedAt })
    .from(cvSubmissions)
    .where(
      and(
        eq(cvSubmissions.status, "departed"),
        cursor ? gt(cvSubmissions.id, cursor) : undefined,
        sql`${departedAt} >= ${from}`,
        sql`${departedAt} < ${until}`,
        hasCheckinSql,
        latestPlacementSql,
        sql`not exists (select 1 from worker_returns r where r.cv_submission_id = cv_submissions.id and (r.status <> 'abroad' or r.contract_ends_on < ${month}::date))`,
        sql`not exists (select 1 from worker_salary_checks s where s.cv_submission_id = cv_submissions.id and s.salary_month = ${month}::date)`,
      ),
    )
    .orderBy(asc(cvSubmissions.id))
    .limit(TASK_BATCH);
}

/** People Portal accounts to nudge, by phone: active, VERIFIED phone, never a minor. */
async function nudgeAccounts(phones: string[]): Promise<Map<string, string>> {
  if (!phones.length) return new Map();
  const rows = await db
    .select({ userId: users.id, phone: users.phone, minor: sql<boolean>`coalesce(${candidateIsMinorSql}, false)` })
    .from(users)
    .leftJoin(candidateProfiles, and(eq(candidateProfiles.userId, users.id), isNull(candidateProfiles.deletedAt)))
    .where(and(inArray(users.phone, phones), isNotNull(users.phoneVerifiedAt), eq(users.status, "active")));
  return new Map(rows.flatMap((r) => (r.phone && !r.minor ? [[r.phone, r.userId] as const] : [])));
}

/**
 * Make the month's rows: in one transaction per placement, insert the waiting row (on conflict do nothing), close an
 * older waiting month of the same CV as "no answer" (at most one month waits), and nudge the worker's People Portal
 * account. Then one staff digest per salary month.
 */
async function askMonth(now: Date): Promise<{ created: number; nudged: number }> {
  const { day, maxMonths } = await salaryCheckSettings();
  const month = askMonthFor(officeDay(now), day);
  if (!month) return { created: 0, nudged: 0 };
  const monthText = monthLabel(month, "en");
  let created = 0;
  let nudged = 0;
  let cursor: string | null = null;
  for (;;) {
    const batch = await askCandidates(month, maxMonths, cursor);
    if (!batch.length) break;
    cursor = batch[batch.length - 1]!.id;
    const due = batch.filter((cv) => salaryMonthDue(officeDay(new Date(cv.departedAt)), month, maxMonths));
    const accounts = await nudgeAccounts([...new Set(due.map((cv) => cv.phone))]);
    for (const cv of due) {
      const userId = accounts.get(cv.phone) ?? null;
      const made = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(workerSalaryChecks)
          .values({ cvSubmissionId: cv.id, organizationId: cv.organizationId, salaryMonth: month })
          .onConflictDoNothing({ target: [workerSalaryChecks.cvSubmissionId, workerSalaryChecks.salaryMonth] })
          .returning({ id: workerSalaryChecks.id });
        if (!row) return false;
        await tx
          .update(workerSalaryChecks)
          .set({ status: "no_answer", updatedAt: now })
          .where(and(eq(workerSalaryChecks.cvSubmissionId, cv.id), eq(workerSalaryChecks.status, "waiting"), lt(workerSalaryChecks.salaryMonth, month)));
        if (userId) {
          await notify(
            { event: "salary.check_due", recipients: [{ userId }], data: { month: monthText }, link: PORTAL_SALARY_ANCHOR, dedupeKey: `salary.check_due:${row.id}` },
            { tx },
          );
        }
        return true;
      });
      if (!made) continue;
      created += 1;
      if (userId) nudged += 1;
    }
    if (batch.length < TASK_BATCH) break;
  }
  if (created) {
    await notifyStaff({
      event: "salary.checks_ready",
      permission: PERMISSION,
      data: { count: created, month: monthText, withAccount: nudged, forStaff: true },
      link: salaryTabHref("send"),
      channels: ["in_app"],
      dedupeKey: `salary.checks_ready:${toMonthParam(month)}`,
    });
  }
  return { created, nudged };
}

export type SalaryDailySummary = { created: number; closed: number; deleted: number; nudged: number };

/**
 * salary_checks.daily: closes unanswered months and deletes old rows (also while switched off), then, while switched
 * on, asks every worker abroad about the month before once the day from Settings has come. Safe to run several times
 * a day and to catch up after downtime (unique month per CV, conflict do nothing, dedupe keys).
 */
export async function runSalaryChecksDaily(now: Date = new Date()): Promise<SalaryDailySummary> {
  const closed = await closeUnanswered(now);
  const deleted = await deleteOld(now);
  if (deleted) logger.info("salary checks: old rows deleted", { deleted });
  const { created, nudged } = (await salaryChecksOn()) ? await askMonth(now) : { created: 0, nudged: 0 };
  return { created, closed, deleted, nudged };
}
