import "server-only";

import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, ne, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { verifiedPhone } from "@/app/talent/_lib/dashboard-queries";
import { db } from "@/db";
import { countries, cvSubmissions, helpRequests, organizations, users, workerCheckins, workerSalaryChecks } from "@/db/schema";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import { SALARY_CHECK_PROBLEM_ANSWERS, type SalaryCheckAnswer, type SalaryCheckOutcome, type SalaryCheckSource, type SalaryCheckStatus } from "@/db/schema/salary-checks";
import type { WorkerReturnStatus } from "@/db/schema/worker-returns";
import { ActionError } from "@/lib/actions";
import { env } from "@/lib/env";
import { maskPhone } from "@/lib/format";
import { logDataAccess } from "@/modules/audit";
import { displayFirstName } from "@/modules/family-contacts/rules";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import type { SessionUser } from "@/modules/identity/session";
import { getSettings } from "@/modules/settings";
import { enabledFeatures, featureOn } from "@/modules/settings/feature-gate";
import { todayInZone } from "@/modules/training/rules";

import {
  addMonths,
  clampDay,
  clampMaxMonths,
  CV_HISTORY_LIMIT,
  monthStart,
  OPEN_LIST_LIMIT,
  RESOLVED_LIST_LIMIT,
  salaryStopReason,
  type StopReason,
} from "./rules";

/**
 * Monthly salary check: server-only reads. Workers reach their months only through the private check-in code or the
 * People Portal account's VERIFIED phone. Every staff read needs candidates.manage; full phone numbers need
 * candidates.view_contact as well, and each list that shows them is logged. The worker's comment and the staff note
 * are returned to staff only.
 */

const PERMISSION = "candidates.manage" as const;
const CHECKIN_CODE = /^[0-9A-Z]{12}$/;

export function staffOnly(ctx: StaffContext): void {
  if (!staffCan(ctx, PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

/** The question needs safety check-ins (the private link) as well as its own switch. */
export async function salaryChecksOn(): Promise<boolean> {
  const on = await enabledFeatures();
  return on.has("ops.worker_checkins") && on.has("ops.salary_checks");
}

/** Settings, Recruitment: the day of the month the question goes out, and after how many months it stops. */
export async function salaryCheckSettings(): Promise<{ day: number; maxMonths: number }> {
  const saved = await getSettings(["salary_checks.day_of_month", "salary_checks.max_months"]).catch(() => null);
  return { day: clampDay(saved?.["salary_checks.day_of_month"]), maxMonths: clampMaxMonths(saved?.["salary_checks.max_months"]) };
}

/** A calendar day in the office's time zone (env DEFAULT_TIMEZONE). */
export function officeDay(at: Date = new Date()): string {
  return todayInZone(env().DEFAULT_TIMEZONE, at);
}

/** When the worker travelled: the stage change to Departed (or when the row was made, for imported rows). */
const departedAtSql = sql<Date>`coalesce(${cvSubmissions.statusChangedAt}, ${cvSubmissions.createdAt})`;

/**
 * No later Departed CV with the same phone number: this CV is the worker's current placement. Raw table names on
 * purpose (see hasCheckinSql in contract-checks): Drizzle writes columns without their table in some select lists.
 */
export const latestPlacementSql = sql<boolean>`not exists (
  select 1 from cv_submissions later
  where later.phone = cv_submissions.phone and later.status = 'departed' and later.id <> cv_submissions.id
    and (coalesce(later.status_changed_at, later.created_at), later.id) > (coalesce(cv_submissions.status_changed_at, cv_submissions.created_at), cv_submissions.id))`;

export const hasCheckinSql = sql<boolean>`exists (select 1 from worker_checkins c where c.cv_submission_id = cv_submissions.id)`;

// ---------------------------------------------------------------------------
// Workers
// ---------------------------------------------------------------------------

export type PublicSalaryCheck = {
  code: string;
  firstName: string;
  /** The month waiting for an answer (at most one per placement). */
  due: { month: string } | null;
  /** The latest month the worker reported a problem for that staff have not closed yet. */
  open: { month: string } | null;
  /** The latest month the worker (or staff) answered. */
  answered: { month: string; answer: SalaryCheckAnswer } | null;
};

/** The worker's salary page: found from any check-in code of the CV. Only the first name and months, never the employer. */
export async function getPublicSalaryCheck(code: string): Promise<PublicSalaryCheck | null> {
  if (!CHECKIN_CODE.test(code)) return null;
  const [cv] = await db
    .select({ id: cvSubmissions.id, name: cvSubmissions.name })
    .from(workerCheckins)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .where(eq(workerCheckins.code, code))
    .limit(1);
  if (!cv) return null;
  const rows = await db
    .select({ month: workerSalaryChecks.salaryMonth, status: workerSalaryChecks.status, answer: workerSalaryChecks.answer })
    .from(workerSalaryChecks)
    .where(eq(workerSalaryChecks.cvSubmissionId, cv.id))
    .orderBy(desc(workerSalaryChecks.salaryMonth))
    .limit(CV_HISTORY_LIMIT);
  const due = rows.find((r) => r.status === "waiting");
  const open = rows.find((r) => r.status === "open");
  const answered = rows.find((r) => r.answer !== null);
  return {
    code,
    firstName: displayFirstName(cv.name),
    due: due ? { month: due.month } : null,
    open: open ? { month: open.month } : null,
    answered: answered?.answer ? { month: answered.month, answer: answered.answer } : null,
  };
}

/** The month waiting for an answer for the CV of a check-in code (the card on /checkin/<code>); null while switched off. */
export async function salaryLinkDue(code: string): Promise<{ month: string } | null> {
  if (!CHECKIN_CODE.test(code) || !(await salaryChecksOn())) return null;
  const [row] = await db
    .select({ month: workerSalaryChecks.salaryMonth })
    .from(workerCheckins)
    .innerJoin(workerSalaryChecks, eq(workerSalaryChecks.cvSubmissionId, workerCheckins.cvSubmissionId))
    .where(and(eq(workerCheckins.code, code), eq(workerSalaryChecks.status, "waiting")))
    .orderBy(desc(workerSalaryChecks.salaryMonth))
    .limit(1);
  return row ?? null;
}

export type SalaryCheckState = {
  /** A month waiting for an answer: ask the question. */
  due: { cvSubmissionId: string; cvCode: string; trade: string; month: string } | null;
  /** A reported problem that staff have not closed yet. */
  open: { cvCode: string; trade: string; month: string } | null;
};

/** People Portal home: the latest Departed CV with the account's VERIFIED phone, and its waiting and open months. */
export async function salaryCheckStateForUser(user: Pick<SessionUser, "phone" | "phoneVerifiedAt">): Promise<SalaryCheckState> {
  const none: SalaryCheckState = { due: null, open: null };
  const phone = verifiedPhone(user);
  if (!phone || !(await salaryChecksOn())) return none;
  const [cv] = await db
    .select({ id: cvSubmissions.id, code: cvSubmissions.code, trade: cvSubmissions.tradeLabel })
    .from(cvSubmissions)
    .where(and(eq(cvSubmissions.phone, phone), eq(cvSubmissions.status, "departed")))
    .orderBy(desc(departedAtSql), desc(cvSubmissions.id))
    .limit(1);
  if (!cv) return none;
  const rows = await db
    .select({ month: workerSalaryChecks.salaryMonth, status: workerSalaryChecks.status })
    .from(workerSalaryChecks)
    .where(and(eq(workerSalaryChecks.cvSubmissionId, cv.id), inArray(workerSalaryChecks.status, ["waiting", "open"])))
    .orderBy(desc(workerSalaryChecks.salaryMonth));
  const due = rows.find((r) => r.status === "waiting");
  const open = rows.find((r) => r.status === "open");
  return {
    due: due ? { cvSubmissionId: cv.id, cvCode: cv.code, trade: cv.trade, month: due.month } : null,
    open: open ? { cvCode: cv.code, trade: cv.trade, month: open.month } : null,
  };
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

export type SalaryCheckItem = {
  id: string;
  cvSubmissionId: string;
  cvCode: string;
  name: string;
  /** Full number only for staff with candidates.view_contact in the Problems lists (which log the view). */
  phone: string | null;
  phoneMasked: string;
  trade: string;
  /** Employer or agency the worker was supplied to when asked (kept if the CV changes later). */
  organizationId: string | null;
  employer: string | null;
  country: string | null;
  month: string;
  status: SalaryCheckStatus;
  sentAt: Date | null;
  answer: SalaryCheckAnswer | null;
  comment: string | null;
  source: SalaryCheckSource | null;
  answeredAt: Date | null;
  outcome: SalaryCheckOutcome | null;
  staffNote: string | null;
  resolvedAt: Date | null;
  resolvedByName: string | null;
  createdAt: Date;
};

const resolver = alias(users, "salary_check_resolver");

async function loadItems(where: SQL | undefined, orderBy: SQL[], limit: number, opts: { canContact: boolean }): Promise<SalaryCheckItem[]> {
  const rows = await db
    .select({
      id: workerSalaryChecks.id,
      cvSubmissionId: workerSalaryChecks.cvSubmissionId,
      cvCode: cvSubmissions.code,
      name: cvSubmissions.name,
      phone: cvSubmissions.phone,
      trade: cvSubmissions.tradeLabel,
      organizationId: workerSalaryChecks.organizationId,
      employer: organizations.name,
      country: countries.name,
      month: workerSalaryChecks.salaryMonth,
      status: workerSalaryChecks.status,
      sentAt: workerSalaryChecks.sentAt,
      answer: workerSalaryChecks.answer,
      comment: workerSalaryChecks.comment,
      source: workerSalaryChecks.source,
      answeredAt: workerSalaryChecks.answeredAt,
      outcome: workerSalaryChecks.outcome,
      staffNote: workerSalaryChecks.staffNote,
      resolvedAt: workerSalaryChecks.resolvedAt,
      resolvedByName: resolver.displayName,
      createdAt: workerSalaryChecks.createdAt,
    })
    .from(workerSalaryChecks)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerSalaryChecks.cvSubmissionId))
    .leftJoin(organizations, eq(organizations.id, workerSalaryChecks.organizationId))
    .leftJoin(countries, eq(countries.code, cvSubmissions.preferredCountryCode))
    .leftJoin(resolver, eq(resolver.id, workerSalaryChecks.resolvedByUserId))
    .where(where)
    .orderBy(...orderBy)
    .limit(limit);
  return rows.map((r) => ({ ...r, phone: opts.canContact ? r.phone : null, phoneMasked: maskPhone(r.phone) }));
}

/**
 * The Problems tab (open items, newest answers first) or the Resolved tab (latest first), optionally for one employer.
 * Phone numbers are full only for staff with candidates.view_contact, and each such view is logged.
 */
export async function listSalaryProblems(ctx: StaffContext, show: "open" | "resolved", opts: { organizationId?: string } = {}): Promise<SalaryCheckItem[]> {
  staffOnly(ctx);
  const canContact = staffCan(ctx, "candidates.view_contact");
  const byOrg = opts.organizationId ? eq(workerSalaryChecks.organizationId, opts.organizationId) : undefined;
  const items =
    show === "open"
      ? await loadItems(and(eq(workerSalaryChecks.status, "open"), byOrg), [desc(workerSalaryChecks.answeredAt)], OPEN_LIST_LIMIT, { canContact })
      : await loadItems(and(eq(workerSalaryChecks.status, "resolved"), byOrg), [desc(workerSalaryChecks.resolvedAt)], RESOLVED_LIST_LIMIT, { canContact });
  if (canContact && items.length) {
    await logDataAccess({
      actorUserId: ctx.user.id,
      subjectType: "cv_submission",
      subjectId: "list",
      dataCategory: "contact",
      accessType: "view",
      reason: "Salary checks queue (phone numbers shown to contact workers)",
      metadata: { codes: items.map((i) => i.cvCode) },
    });
  }
  return items;
}

/** To send: months waiting for an answer that nobody has sent yet (oldest asked first). The phone stays masked. */
export async function listSalaryChecksToSend(ctx: StaffContext): Promise<SalaryCheckItem[]> {
  staffOnly(ctx);
  return loadItems(and(eq(workerSalaryChecks.status, "waiting"), isNull(workerSalaryChecks.sentAt)), [asc(workerSalaryChecks.createdAt), asc(workerSalaryChecks.id)], OPEN_LIST_LIMIT, { canContact: false });
}

/** Sent, no answer yet: waiting months staff already sent (latest sent first). The phone stays masked. */
export async function listSentSalaryChecks(ctx: StaffContext): Promise<SalaryCheckItem[]> {
  staffOnly(ctx);
  return loadItems(and(eq(workerSalaryChecks.status, "waiting"), isNotNull(workerSalaryChecks.sentAt)), [desc(workerSalaryChecks.sentAt), asc(workerSalaryChecks.id)], OPEN_LIST_LIMIT, { canContact: false });
}

export type SalaryCheckCounts = { open: number; toSend: number; sent: number };

/** Home tiles, the tab card and the queue tabs. */
export async function countSalaryChecks(ctx: StaffContext): Promise<SalaryCheckCounts> {
  staffOnly(ctx);
  const [row] = await db
    .select({
      open: sql<number>`count(*) filter (where ${workerSalaryChecks.status} = 'open')::int`,
      toSend: sql<number>`count(*) filter (where ${workerSalaryChecks.status} = 'waiting' and ${workerSalaryChecks.sentAt} is null)::int`,
      sent: sql<number>`count(*) filter (where ${workerSalaryChecks.status} = 'waiting' and ${workerSalaryChecks.sentAt} is not null)::int`,
    })
    .from(workerSalaryChecks)
    .where(inArray(workerSalaryChecks.status, ["open", "waiting"]));
  return { open: row?.open ?? 0, toSend: row?.toSend ?? 0, sent: row?.sent ?? 0 };
}

/** The employer's name for the filter chip (null when it no longer exists). */
export async function salaryEmployerName(ctx: StaffContext, organizationId: string): Promise<string | null> {
  staffOnly(ctx);
  const [org] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  return org?.name ?? null;
}

export type SalaryEmployerRow = {
  /** null = the employer was not recorded on the CV when the worker was asked. */
  organizationId: string | null;
  name: string | null;
  workers: number;
  asked: number;
  answers: number;
  onTime: number;
  late: number;
  notPaid: number;
  paidLess: number;
  noAnswer: number;
  open: number;
  /** Problem months (isProblemMonth: a month closed as "no real problem" does not count): late, and any other problem. */
  lateProblems: number;
  unpaidProblems: number;
};

/**
 * By employer: numbers only (no worker names) over the last `months` salary months. Employers with open problems come
 * first, then those with more problem months. The answer columns count what workers said; the problem counts follow
 * isProblemMonth and the employer scorecard (a problem answer that staff did not close as "no real problem").
 */
export async function salaryByEmployer(ctx: StaffContext, opts: { months: number }): Promise<SalaryEmployerRow[]> {
  staffOnly(ctx);
  const since = addMonths(monthStart(officeDay()), -opts.months);
  const w = workerSalaryChecks;
  const problemMonth = sql`(${inArray(w.answer, [...SALARY_CHECK_PROBLEM_ANSWERS])} and (${w.outcome} is null or ${w.outcome} <> 'no_problem'))`;
  const rows = await db
    .select({
      organizationId: w.organizationId,
      name: organizations.name,
      workers: sql<number>`count(distinct ${w.cvSubmissionId})::int`,
      asked: count(),
      answers: sql<number>`count(${w.answer})::int`,
      onTime: sql<number>`count(*) filter (where ${w.answer} = 'on_time')::int`,
      late: sql<number>`count(*) filter (where ${w.answer} = 'late')::int`,
      notPaid: sql<number>`count(*) filter (where ${w.answer} = 'not_paid')::int`,
      paidLess: sql<number>`count(*) filter (where ${w.answer} = 'paid_less')::int`,
      noAnswer: sql<number>`count(*) filter (where ${w.status} = 'no_answer')::int`,
      open: sql<number>`count(*) filter (where ${w.status} = 'open')::int`,
      lateProblems: sql<number>`count(*) filter (where ${problemMonth} and ${w.answer} = 'late')::int`,
      unpaidProblems: sql<number>`count(*) filter (where ${problemMonth} and ${w.answer} <> 'late')::int`,
    })
    .from(w)
    .leftJoin(organizations, eq(organizations.id, w.organizationId))
    .where(gte(w.salaryMonth, since))
    .groupBy(w.organizationId, organizations.name)
    .orderBy(desc(sql`count(*) filter (where ${w.status} = 'open')`), desc(sql`count(*) filter (where ${problemMonth})`), sql`${organizations.name} asc nulls last`)
    .limit(OPEN_LIST_LIMIT);
  return rows;
}

export type SalaryMonthSummary = { month: string; status: SalaryCheckStatus; answer: SalaryCheckAnswer | null; outcome: SalaryCheckOutcome | null };

/** The last `months` salary months per CV (newest first): the short history and the problem streak on queue rows. */
export async function recentMonthsForCvs(ctx: StaffContext, cvIds: readonly string[], months: number): Promise<Map<string, SalaryMonthSummary[]>> {
  staffOnly(ctx);
  const ids = [...new Set(cvIds)];
  const out = new Map<string, SalaryMonthSummary[]>();
  if (!ids.length) return out;
  const since = addMonths(monthStart(officeDay()), -months - 1);
  const rows = await db
    .select({ cvSubmissionId: workerSalaryChecks.cvSubmissionId, month: workerSalaryChecks.salaryMonth, status: workerSalaryChecks.status, answer: workerSalaryChecks.answer, outcome: workerSalaryChecks.outcome })
    .from(workerSalaryChecks)
    .where(and(inArray(workerSalaryChecks.cvSubmissionId, ids), gte(workerSalaryChecks.salaryMonth, since)))
    .orderBy(desc(workerSalaryChecks.salaryMonth));
  for (const { cvSubmissionId, ...summary } of rows) {
    const list = out.get(cvSubmissionId) ?? [];
    if (list.length < months) list.push(summary);
    out.set(cvSubmissionId, list);
  }
  return out;
}

/** Open urgent help requests per CV (read-only, for the "Help request open" badge); empty while help requests are off. */
export async function openHelpRequestsForCvs(ctx: StaffContext, cvIds: readonly string[]): Promise<Map<string, string>> {
  staffOnly(ctx);
  const ids = [...new Set(cvIds)];
  if (!ids.length || !(await featureOn("ops.help_requests"))) return new Map();
  const rows = await db
    .select({ id: helpRequests.id, cvSubmissionId: helpRequests.cvSubmissionId })
    .from(helpRequests)
    .where(and(inArray(helpRequests.cvSubmissionId, ids), ne(helpRequests.status, "resolved")));
  return new Map(rows.flatMap((r) => (r.cvSubmissionId ? [[r.cvSubmissionId, r.id] as const] : [])));
}

export type CvSalaryHistory = {
  cv: { status: CvSubmissionStatus; departedOn: string; organizationId: string | null; organizationName: string | null };
  /** Newest month first, at most CV_HISTORY_LIMIT (the card never shows the phone number). */
  rows: SalaryCheckItem[];
  /** Why the month before is not asked (null = it is). */
  stopReason: StopReason | null;
  day: number;
};

/** Everything the CV page card needs; null when the CV does not exist. */
export async function salaryHistoryForCv(ctx: StaffContext, cvSubmissionId: string): Promise<CvSalaryHistory | null> {
  staffOnly(ctx);
  const [cv] = await db
    .select({
      status: cvSubmissions.status,
      departedAt: departedAtSql,
      organizationId: cvSubmissions.placedOrganizationId,
      organizationName: organizations.name,
      hasCheckin: hasCheckinSql,
      isLatest: latestPlacementSql,
      returnStatus: sql<WorkerReturnStatus | null>`(select r.status from worker_returns r where r.cv_submission_id = cv_submissions.id)`,
      contractEndsOn: sql<string | null>`(select r.contract_ends_on::text from worker_returns r where r.cv_submission_id = cv_submissions.id)`,
    })
    .from(cvSubmissions)
    .leftJoin(organizations, eq(organizations.id, cvSubmissions.placedOrganizationId))
    .where(eq(cvSubmissions.id, cvSubmissionId))
    .limit(1);
  if (!cv) return null;
  const [rows, settings] = await Promise.all([
    loadItems(eq(workerSalaryChecks.cvSubmissionId, cvSubmissionId), [desc(workerSalaryChecks.salaryMonth)], CV_HISTORY_LIMIT, { canContact: false }),
    salaryCheckSettings(),
  ]);
  const departedOn = officeDay(new Date(cv.departedAt));
  const stopReason = salaryStopReason({
    cvStatus: cv.status,
    hasCheckin: Boolean(cv.hasCheckin),
    isLatestPlacement: Boolean(cv.isLatest),
    returnStatus: cv.returnStatus,
    contractEndsOn: cv.contractEndsOn,
    departedOn,
    month: addMonths(monthStart(officeDay()), -1),
    maxMonths: settings.maxMonths,
  });
  return { cv: { status: cv.status, departedOn, organizationId: cv.organizationId, organizationName: cv.organizationName }, rows, stopReason, day: settings.day };
}
