import "server-only";

import { and, count, desc, eq, inArray, ne, sql } from "drizzle-orm";

import { db } from "@/db";
import { cvSubmissions, employerFeedback, workerCheckins, workerReturns, workerReviews } from "@/db/schema";
import type { WorkerReturnOutcome } from "@/db/schema/worker-returns";

import type { CheckinSummary, FeedbackSummary, RecentReturn, RecentReview, ReturnsSummary, ReviewSummary } from "../types";
import { addCvIds, countWhere, cvIdsWhere, toNumberOrNull, type SourceResult } from "./sql";

/**
 * What placed workers and their employers told us, per employer (through the CV's employer,
 * cv_submissions.placed_organization_id): employer feedback on our workers, reviews from workers (about OUR service),
 * safety check-in answers and returning workers. Only check-ins count toward the signal; the rest is information.
 * Free text (review texts, return notes) is read for one employer only, and only for candidates.manage.
 */

const placedOrg = cvSubmissions.placedOrganizationId;

export async function feedbackByOrg(orgIds: readonly string[]): Promise<Map<string, FeedbackSummary>> {
  const out = new Map<string, FeedbackSummary>();
  if (!orgIds.length) return out;
  const answered = sql`${employerFeedback.status} = 'answered'`;
  const rows = await db
    .select({
      organizationId: placedOrg,
      answered: countWhere(answered),
      avgWorkQuality: sql`round(avg(${employerFeedback.workQuality}) filter (where ${answered}), 1)`.mapWith(toNumberOrNull),
      avgConduct: sql`round(avg(${employerFeedback.conduct}) filter (where ${answered}), 1)`.mapWith(toNumberOrNull),
      wouldRehireYes: countWhere(sql`${answered} and ${employerFeedback.wouldRehire} = true`),
      wouldRehireNo: countWhere(sql`${answered} and ${employerFeedback.wouldRehire} = false`),
      waiting: countWhere(sql`${employerFeedback.status} in ('due', 'sent')`),
    })
    .from(employerFeedback)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, employerFeedback.cvSubmissionId))
    .where(inArray(placedOrg, [...orgIds]))
    .groupBy(placedOrg);
  for (const { organizationId, ...summary } of rows) if (organizationId) out.set(organizationId, summary);
  return out;
}

export function emptyFeedback(): FeedbackSummary {
  return { answered: 0, avgWorkQuality: null, avgConduct: null, wouldRehireYes: 0, wouldRehireNo: 0, waiting: 0 };
}

export async function reviewsByOrg(orgIds: readonly string[]): Promise<Map<string, Omit<ReviewSummary, "recent">>> {
  const out = new Map<string, Omit<ReviewSummary, "recent">>();
  if (!orgIds.length) return out;
  const rows = await db
    .select({
      organizationId: placedOrg,
      count: count(),
      avgRating: sql`round(avg(${workerReviews.rating}), 1)`.mapWith(toNumberOrNull),
      lowRatings: countWhere(sql`${workerReviews.rating} <= 2`),
    })
    .from(workerReviews)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerReviews.cvSubmissionId))
    .where(and(inArray(placedOrg, [...orgIds]), ne(workerReviews.status, "rejected")))
    .groupBy(placedOrg);
  for (const { organizationId, ...summary } of rows) if (organizationId) out.set(organizationId, summary);
  return out;
}

export function emptyReviews(): Omit<ReviewSummary, "recent"> {
  return { count: 0, avgRating: null, lowRatings: 0 };
}

/** The latest review texts from workers placed with one employer (candidates.manage only; rejected reviews left out). */
export async function recentReviews(organizationId: string, limit: number): Promise<RecentReview[]> {
  return db
    .select({ id: workerReviews.id, rating: workerReviews.rating, displayName: workerReviews.displayName, body: workerReviews.body, status: workerReviews.status, createdAt: workerReviews.createdAt })
    .from(workerReviews)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerReviews.cvSubmissionId))
    .where(and(eq(placedOrg, organizationId), ne(workerReviews.status, "rejected")))
    .orderBy(desc(workerReviews.createdAt))
    .limit(limit);
}

/** Safety check-in answers. A problem: answered not paid on time or not treated well, in the counted months. */
export async function checkinsByOrg(orgIds: readonly string[], since: Date): Promise<SourceResult<CheckinSummary>> {
  const result: SourceResult<CheckinSummary> = { byOrg: new Map(), problemCvIds: new Map() };
  if (!orgIds.length) return result;
  const rows = await db
    .select({
      organizationId: placedOrg,
      answered: countWhere(sql`${workerCheckins.answeredAt} is not null`),
      notPaidOnTime: countWhere(sql`${workerCheckins.paidOnTime} = false`),
      notTreatedWell: countWhere(sql`${workerCheckins.treatedWell} = false`),
      problemCvIds: cvIdsWhere(workerCheckins.cvSubmissionId, sql`${workerCheckins.answeredAt} >= ${since} and (${workerCheckins.paidOnTime} = false or ${workerCheckins.treatedWell} = false)`),
    })
    .from(workerCheckins)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .where(inArray(placedOrg, [...orgIds]))
    .groupBy(placedOrg);
  for (const { organizationId, problemCvIds, ...summary } of rows) {
    if (!organizationId) continue;
    result.byOrg.set(organizationId, { ...summary, problemWorkersInWindow: problemCvIds?.length ?? 0 });
    addCvIds(result.problemCvIds, organizationId, problemCvIds);
  }
  return result;
}

export function emptyCheckins(): CheckinSummary {
  return { answered: 0, notPaidOnTime: 0, notTreatedWell: 0, problemWorkersInWindow: 0 };
}

/** Returning workers: totals per status and outcome, and how many came back before the contract end they recorded. */
export async function returnsByOrg(orgIds: readonly string[]): Promise<Map<string, Omit<ReturnsSummary, "recent">>> {
  const out = new Map<string, Omit<ReturnsSummary, "recent">>();
  if (!orgIds.length) return out;
  const rows = await db
    .select({
      organizationId: placedOrg,
      status: workerReturns.status,
      outcome: workerReturns.outcome,
      n: count(),
      early: countWhere(sql`${workerReturns.returnedOn} < ${workerReturns.contractEndsOn}`),
    })
    .from(workerReturns)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerReturns.cvSubmissionId))
    .where(inArray(placedOrg, [...orgIds]))
    .groupBy(placedOrg, workerReturns.status, workerReturns.outcome);
  for (const r of rows) {
    if (!r.organizationId) continue;
    const s = out.get(r.organizationId) ?? emptyReturns();
    s.total += r.n;
    s[r.status] += r.n;
    s.backBeforeContractEnd += r.early;
    if (r.outcome) s.outcomes[r.outcome] = (s.outcomes[r.outcome] ?? 0) + r.n;
    out.set(r.organizationId, s);
  }
  for (const s of out.values()) s.redeployed = s.outcomes.redeployed ?? 0;
  return out;
}

export function emptyReturns(): Omit<ReturnsSummary, "recent"> {
  return { total: 0, abroad: 0, available: 0, closed: 0, outcomes: {} as Partial<Record<WorkerReturnOutcome, number>>, backBeforeContractEnd: 0, redeployed: 0 };
}

/** The latest returns from one employer with the worker's and the staff note (candidates.manage only). */
export async function recentReturns(organizationId: string, limit: number): Promise<RecentReturn[]> {
  const rows = await db
    .select({
      id: workerReturns.id,
      cvId: cvSubmissions.id,
      cvCode: cvSubmissions.code,
      status: workerReturns.status,
      returnedOn: workerReturns.returnedOn,
      contractEndsOn: workerReturns.contractEndsOn,
      outcome: workerReturns.outcome,
      workerNote: workerReturns.workerNote,
      staffNote: workerReturns.staffNote,
      updatedAt: workerReturns.updatedAt,
    })
    .from(workerReturns)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerReturns.cvSubmissionId))
    .where(eq(placedOrg, organizationId))
    .orderBy(desc(workerReturns.updatedAt))
    .limit(limit);
  return rows.map(({ cvId, cvCode, ...r }) => ({ ...r, cv: { id: cvId, code: cvCode } }));
}
