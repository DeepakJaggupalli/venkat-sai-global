import "server-only";

import { and, count, desc, eq, inArray, ne, sql } from "drizzle-orm";

import { db } from "@/db";
import { cvSubmissions, helpRequests, workerContractChecks, workerSalaryChecks } from "@/db/schema";
import { SALARY_CHECK_PROBLEM_ANSWERS, type SalaryCheckProblemAnswer } from "@/db/schema/salary-checks";

import { EMPLOYER_PROBLEM_HELP_KINDS } from "../constants";
import type { ContractSummary, HelpSummary, RecentContractProblem, RecentHelp, SalarySummary } from "../types";
import { addCvIds, countWhere, cvIdsWhere, type SourceResult } from "./sql";

/**
 * Workers' problems per employer: help requests (through the CV's employer), contract checks and salary checks (the
 * employer copied onto the row when the worker answered, else the CV's employer). Messages, comments and staff notes
 * are never read here. Help requests without a CV (a People Portal account matched by phone only) cannot be tied to
 * an employer and are not counted.
 */

const placedOrg = cvSubmissions.placedOrganizationId;
const PROBLEM_KINDS = new Set<string>(EMPLOYER_PROBLEM_HELP_KINDS);

export async function helpByOrg(orgIds: readonly string[], since: Date): Promise<SourceResult<Omit<HelpSummary, "recent">>> {
  const result: SourceResult<Omit<HelpSummary, "recent">> = { byOrg: new Map(), problemCvIds: new Map() };
  if (!orgIds.length) return result;
  const inWindow = sql`${helpRequests.createdAt} >= ${since}`;
  const rows = await db
    .select({
      organizationId: placedOrg,
      kind: helpRequests.kind,
      allTime: count(),
      inWindow: countWhere(inWindow),
      open: countWhere(sql`${helpRequests.status} <> 'resolved'`),
      // A problem unless staff closed it as "no help needed" (the kind is checked below).
      problemCvIds: cvIdsWhere(helpRequests.cvSubmissionId, sql`${inWindow} and not (${helpRequests.status} = 'resolved' and ${helpRequests.outcome} = 'not_needed')`),
    })
    .from(helpRequests)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, helpRequests.cvSubmissionId))
    .where(inArray(placedOrg, [...orgIds]))
    .groupBy(placedOrg, helpRequests.kind)
    .orderBy(helpRequests.kind);
  const problemIds = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!r.organizationId) continue;
    const s = result.byOrg.get(r.organizationId) ?? { kinds: [], total: 0, open: 0, problemWorkersInWindow: 0 };
    const countsAsProblem = PROBLEM_KINDS.has(r.kind);
    s.kinds.push({ kind: r.kind, inWindow: r.inWindow, allTime: r.allTime, open: r.open, countsAsProblem });
    s.total += r.allTime;
    s.open += r.open;
    result.byOrg.set(r.organizationId, s);
    if (countsAsProblem) addCvIds(problemIds, r.organizationId, r.problemCvIds);
  }
  for (const [organizationId, ids] of problemIds) {
    result.problemCvIds.set(organizationId, ids);
    const s = result.byOrg.get(organizationId);
    if (s) s.problemWorkersInWindow = ids.size;
  }
  return result;
}

export function emptyHelp(): Omit<HelpSummary, "recent"> {
  return { kinds: [], total: 0, open: 0, problemWorkersInWindow: 0 };
}

/** The latest help requests of workers placed with one employer: no message, no contact details (candidates.manage only). */
export async function recentHelp(organizationId: string, limit: number): Promise<RecentHelp[]> {
  const rows = await db
    .select({
      id: helpRequests.id,
      code: helpRequests.code,
      kind: helpRequests.kind,
      status: helpRequests.status,
      outcome: helpRequests.outcome,
      createdAt: helpRequests.createdAt,
      cvId: cvSubmissions.id,
      cvCode: cvSubmissions.code,
    })
    .from(helpRequests)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, helpRequests.cvSubmissionId))
    .where(eq(placedOrg, organizationId))
    .orderBy(desc(helpRequests.createdAt))
    .limit(limit);
  return rows.map(({ cvId, cvCode, ...r }) => ({ ...r, cv: { id: cvId, code: cvCode } }));
}

const contractOrg = sql<string>`coalesce(${workerContractChecks.organizationId}, ${placedOrg})`;

/**
 * Contract checks. A problem: answered No or Not sure in the counted months, unless staff found no real difference.
 * Closed as Not fixed in the counted months makes the employer a Concern on its own.
 */
export async function contractByOrg(orgIds: readonly string[], since: Date): Promise<SourceResult<Omit<ContractSummary, "recent">>> {
  const result: SourceResult<Omit<ContractSummary, "recent">> = { byOrg: new Map(), problemCvIds: new Map() };
  if (!orgIds.length) return result;
  const rows = await db
    .select({
      organizationId: contractOrg,
      answer: workerContractChecks.answer,
      status: workerContractChecks.status,
      outcome: workerContractChecks.outcome,
      n: count(),
      notFixedInWindow: countWhere(sql`${workerContractChecks.outcome} = 'not_fixed' and ${workerContractChecks.resolvedAt} >= ${since}`),
      problemCvIds: cvIdsWhere(
        workerContractChecks.cvSubmissionId,
        sql`${workerContractChecks.answer} in ('no', 'not_sure') and ${workerContractChecks.answeredAt} >= ${since} and not (${workerContractChecks.status} = 'resolved' and ${workerContractChecks.outcome} = 'no_difference')`,
      ),
    })
    .from(workerContractChecks)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerContractChecks.cvSubmissionId))
    .where(inArray(contractOrg, [...orgIds]))
    .groupBy(contractOrg, workerContractChecks.answer, workerContractChecks.status, workerContractChecks.outcome);
  for (const r of rows) {
    const s = result.byOrg.get(r.organizationId) ?? emptyContracts();
    s.answers[r.answer] += r.n;
    if (r.status === "open") s.open += r.n;
    if (r.outcome) s.outcomes[r.outcome] = (s.outcomes[r.outcome] ?? 0) + r.n;
    s.notFixedInWindow += r.notFixedInWindow;
    result.byOrg.set(r.organizationId, s);
    addCvIds(result.problemCvIds, r.organizationId, r.problemCvIds);
  }
  for (const [organizationId, ids] of result.problemCvIds) {
    const s = result.byOrg.get(organizationId);
    if (s) s.problemWorkersInWindow = ids.size;
  }
  return result;
}

export function emptyContracts(): Omit<ContractSummary, "recent"> {
  return { answers: { yes: 0, no: 0, not_sure: 0 }, open: 0, outcomes: {}, notFixedInWindow: 0, problemWorkersInWindow: 0 };
}

/** The latest No / Not sure answers for one employer: CV code, answer and outcome only (never the comment or staff note). */
export async function recentContractProblems(organizationId: string, limit: number): Promise<RecentContractProblem[]> {
  const rows = await db
    .select({
      id: workerContractChecks.id,
      cvId: cvSubmissions.id,
      cvCode: cvSubmissions.code,
      answer: workerContractChecks.answer,
      status: workerContractChecks.status,
      outcome: workerContractChecks.outcome,
      answeredAt: workerContractChecks.answeredAt,
    })
    .from(workerContractChecks)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerContractChecks.cvSubmissionId))
    .where(and(eq(contractOrg, organizationId), ne(workerContractChecks.answer, "yes")))
    .orderBy(desc(workerContractChecks.answeredAt))
    .limit(limit);
  return rows.map(({ cvId, cvCode, ...r }) => ({ ...r, cv: { id: cvId, code: cvCode } }));
}

const salaryOrg = sql<string>`coalesce(${workerSalaryChecks.organizationId}, ${placedOrg})`;

/**
 * Monthly salary checks (read directly, per the wave-4 contract: cv_submission_id, organization_id, salary_month,
 * answer, status and outcome only; never the comment or staff note). A problem: a problem answer that staff did not
 * close as "no_problem" ("worker_declined" still counts). The counted months start at `sinceMonth` (YYYY-MM-01).
 * The caller reads it only while both ops.worker_checkins and ops.salary_checks are on.
 */
export async function salaryByOrg(orgIds: readonly string[], sinceMonth: string): Promise<SourceResult<SalarySummary>> {
  const result: SourceResult<SalarySummary> = { byOrg: new Map(), problemCvIds: new Map() };
  if (!orgIds.length) return result;
  const inWindow = sql`${workerSalaryChecks.salaryMonth} >= ${sinceMonth}`;
  const rows = await db
    .select({
      organizationId: salaryOrg,
      answer: workerSalaryChecks.answer,
      n: count(),
      inWindow: countWhere(inWindow),
      open: countWhere(sql`${workerSalaryChecks.status} = 'open'`),
      workers: sql<string[]>`array_agg(distinct ${workerSalaryChecks.cvSubmissionId}::text)`,
      problemCvIds: cvIdsWhere(workerSalaryChecks.cvSubmissionId, inWindow),
    })
    .from(workerSalaryChecks)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerSalaryChecks.cvSubmissionId))
    .where(
      and(
        inArray(salaryOrg, [...orgIds]),
        inArray(workerSalaryChecks.answer, [...SALARY_CHECK_PROBLEM_ANSWERS]),
        sql`(${workerSalaryChecks.outcome} is null or ${workerSalaryChecks.outcome} <> 'no_problem')`,
      ),
    )
    .groupBy(salaryOrg, workerSalaryChecks.answer);
  const workers = new Map<string, Set<string>>();
  for (const r of rows) {
    const s = result.byOrg.get(r.organizationId) ?? emptySalary();
    s.problemReports += r.n;
    s.problemReportsInWindow += r.inWindow;
    s.open += r.open;
    if (isProblemAnswer(r.answer)) s.byAnswer[r.answer] += r.n;
    result.byOrg.set(r.organizationId, s);
    addCvIds(workers, r.organizationId, r.workers);
    addCvIds(result.problemCvIds, r.organizationId, r.problemCvIds);
  }
  for (const [organizationId, s] of result.byOrg) {
    s.workers = workers.get(organizationId)?.size ?? 0;
    s.workersInWindow = result.problemCvIds.get(organizationId)?.size ?? 0;
  }
  return result;
}

function isProblemAnswer(answer: string | null): answer is SalaryCheckProblemAnswer {
  return (SALARY_CHECK_PROBLEM_ANSWERS as readonly (string | null)[]).includes(answer);
}

export function emptySalary(): SalarySummary {
  const byAnswer = Object.fromEntries(SALARY_CHECK_PROBLEM_ANSWERS.map((a) => [a, 0])) as Record<SalaryCheckProblemAnswer, number>;
  return { problemReports: 0, problemReportsInWindow: 0, workers: 0, workersInWindow: 0, open: 0, byAnswer };
}
