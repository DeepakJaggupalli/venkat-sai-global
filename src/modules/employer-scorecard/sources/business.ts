import "server-only";

import { and, count, desc, eq, inArray, isNull, ne, notInArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { employerWatchFlags, invoices, requirementRequests, users } from "@/db/schema";
import type { EmployerWatchLevel } from "@/db/schema/employer-watch";
import { PAYABLE_STATUSES } from "@/modules/commercial/invoices";
import { effectiveLevel } from "@/modules/employer-watch/rules";

import { PLACED_PIPELINE_STATUSES } from "../constants";
import { roundOne } from "../rules";
import type { CurrencyPayments, RecentRequirement, RequirementsSummary, WatchHistoryRow, WatchSummary } from "../types";
import { countWhere, sqlList, toNumberOrNull } from "./sql";

/**
 * The employer as a business: the watch list (levels, reasons and who; never the details or clear reasons), its
 * requirements and its invoices. Invoices are counted per currency and never added across currencies; the signal only
 * uses days (past due, days late), never amounts.
 */

const flaggedBy = alias(users, "scorecard_flagged_by");
const clearedBy = alias(users, "scorecard_cleared_by");

/** The effective level of each employer's active (not cleared) flags; employers without one are left out. */
export async function watchByOrg(orgIds: readonly string[]): Promise<Map<string, Omit<WatchSummary, "history">>> {
  const out = new Map<string, Omit<WatchSummary, "history">>();
  if (!orgIds.length) return out;
  const rows = await db
    .selectDistinct({ organizationId: employerWatchFlags.organizationId, level: employerWatchFlags.level })
    .from(employerWatchFlags)
    .where(and(inArray(employerWatchFlags.organizationId, [...orgIds]), isNull(employerWatchFlags.clearedAt)));
  const levels = new Map<string, EmployerWatchLevel[]>();
  for (const r of rows) levels.set(r.organizationId, [...(levels.get(r.organizationId) ?? []), r.level]);
  for (const [organizationId, active] of levels) out.set(organizationId, { level: effectiveLevel(active) });
  return out;
}

export function emptyWatch(): Omit<WatchSummary, "history"> {
  return { level: null };
}

/** Every flag of one employer, newest first: level, reason, source, who and when; never the details or clear reason. */
export async function watchHistory(organizationId: string, limit: number): Promise<WatchHistoryRow[]> {
  return db
    .select({
      id: employerWatchFlags.id,
      level: employerWatchFlags.level,
      reason: employerWatchFlags.reason,
      source: employerWatchFlags.source,
      createdAt: employerWatchFlags.createdAt,
      flaggedByName: flaggedBy.displayName,
      clearedAt: employerWatchFlags.clearedAt,
      clearedByName: clearedBy.displayName,
    })
    .from(employerWatchFlags)
    .leftJoin(flaggedBy, eq(flaggedBy.id, employerWatchFlags.flaggedByUserId))
    .leftJoin(clearedBy, eq(clearedBy.id, employerWatchFlags.clearedByUserId))
    .where(eq(employerWatchFlags.organizationId, organizationId))
    .orderBy(desc(employerWatchFlags.createdAt))
    .limit(limit);
}

/** Submitted requirements per status (drafts are left out) and the positions they asked for. */
export async function requirementsByOrg(orgIds: readonly string[]): Promise<Map<string, Omit<RequirementsSummary, "recent">>> {
  const out = new Map<string, Omit<RequirementsSummary, "recent">>();
  if (!orgIds.length) return out;
  const rows = await db
    .select({ organizationId: requirementRequests.organizationId, status: requirementRequests.status, n: count(), positions: sql<number>`sum(${requirementRequests.totalPositions})`.mapWith(Number) })
    .from(requirementRequests)
    .where(and(inArray(requirementRequests.organizationId, [...orgIds]), ne(requirementRequests.status, "draft")))
    .groupBy(requirementRequests.organizationId, requirementRequests.status);
  for (const r of rows) {
    if (!r.organizationId) continue;
    const s = out.get(r.organizationId) ?? emptyRequirements();
    s.byStatus[r.status] = r.n;
    s.total += r.n;
    s.positions += r.positions;
    out.set(r.organizationId, s);
  }
  return out;
}

export function emptyRequirements(): Omit<RequirementsSummary, "recent"> {
  return { byStatus: {}, total: 0, positions: 0 };
}

/**
 * The latest submitted requirements of one employer (requirements.view only), with the hiring-pipeline placements on
 * their jobs. The outer table is named in plain SQL: in a single-table select Drizzle writes columns without their table.
 */
export async function recentRequirements(organizationId: string, limit: number): Promise<RecentRequirement[]> {
  return db
    .select({
      id: requirementRequests.id,
      code: requirementRequests.code,
      title: requirementRequests.title,
      status: requirementRequests.status,
      totalPositions: requirementRequests.totalPositions,
      submittedAt: requirementRequests.submittedAt,
      closedAt: requirementRequests.closedAt,
      placements: sql<number>`(select count(*)::int from placements p join jobs j on j.id = p.job_id where j.requirement_id = requirement_requests.id and p.status in ${sqlList(PLACED_PIPELINE_STATUSES)})`,
    })
    .from(requirementRequests)
    .where(and(eq(requirementRequests.organizationId, organizationId), ne(requirementRequests.status, "draft")))
    .orderBy(desc(requirementRequests.submittedAt), desc(requirementRequests.createdAt))
    .limit(limit);
}

export type InvoiceFacts = {
  /** One row per currency, by currency code. */
  currencies: CurrencyPayments[];
  /** Over every currency: days past due of the oldest unpaid invoice (null = none past due). */
  oldestOverdueDays: number | null;
  /** Over every currency: average days late of invoices paid in the counted months (null = none). */
  avgDaysLatePaid: number | null;
};

/**
 * Issued invoices (not drafts, void or credit notes), including per-worker invoices, per employer and currency.
 * Unpaid = still payable with something outstanding; days past due and days late are whole days, at least 0.
 */
export async function invoicesByOrg(orgIds: readonly string[], since: Date, now: Date): Promise<Map<string, InvoiceFacts>> {
  const out = new Map<string, InvoiceFacts>();
  if (!orgIds.length) return out;
  const unpaid = sql`${invoices.status} in ${sqlList(PAYABLE_STATUSES)} and ${invoices.totalMinor} > ${invoices.amountPaidMinor}`;
  const pastDue = sql`greatest(0, floor(extract(epoch from (${now}::timestamptz - ${invoices.dueAt})) / 86400))`;
  const paidCounted = sql`${invoices.paidAt} >= ${since} and ${invoices.dueAt} is not null and ${invoices.totalMinor} > 0`;
  const daysLate = sql`greatest(0, floor(extract(epoch from (${invoices.paidAt} - ${invoices.dueAt})) / 86400))`;
  const rows = await db
    .select({
      organizationId: invoices.organizationId,
      currency: invoices.currency,
      issued: count(),
      open: countWhere(unpaid),
      outstandingMinor: sql<number>`coalesce(sum(${invoices.totalMinor} - ${invoices.amountPaidMinor}) filter (where ${unpaid}), 0)`.mapWith(Number),
      oldestDaysPastDue: sql`max(${pastDue}) filter (where ${unpaid} and ${invoices.dueAt} is not null)`.mapWith(toNumberOrNull),
      paidInWindow: countWhere(sql`${invoices.paidAt} >= ${since}`),
      paidLate: countWhere(sql`${paidCounted} and ${daysLate} >= 1`),
      lateCounted: countWhere(paidCounted),
      daysLateSum: sql<number>`coalesce(sum(${daysLate}) filter (where ${paidCounted}), 0)`.mapWith(Number),
    })
    .from(invoices)
    .where(and(inArray(invoices.organizationId, [...orgIds]), eq(invoices.documentType, "invoice"), notInArray(invoices.status, ["draft", "void"])))
    .groupBy(invoices.organizationId, invoices.currency)
    .orderBy(invoices.currency);
  const late = new Map<string, { sum: number; n: number }>();
  for (const { organizationId, lateCounted, daysLateSum, oldestDaysPastDue, ...r } of rows) {
    if (!organizationId) continue;
    const facts = out.get(organizationId) ?? { currencies: [], oldestOverdueDays: null, avgDaysLatePaid: null };
    const overdue = oldestDaysPastDue && oldestDaysPastDue > 0 ? oldestDaysPastDue : null;
    facts.currencies.push({ ...r, oldestDaysPastDue: overdue, avgDaysLate: lateCounted ? roundOne(daysLateSum / lateCounted) : null });
    if (overdue !== null && (facts.oldestOverdueDays === null || overdue > facts.oldestOverdueDays)) facts.oldestOverdueDays = overdue;
    const l = late.get(organizationId) ?? { sum: 0, n: 0 };
    late.set(organizationId, { sum: l.sum + daysLateSum, n: l.n + lateCounted });
    out.set(organizationId, facts);
  }
  for (const [organizationId, l] of late) {
    const facts = out.get(organizationId);
    if (facts && l.n) facts.avgDaysLatePaid = roundOne(l.sum / l.n);
  }
  return out;
}
