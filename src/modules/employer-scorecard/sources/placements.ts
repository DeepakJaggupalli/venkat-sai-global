import "server-only";

import { and, count, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { placements } from "@/db/schema";

import { IN_PROGRESS_CV_STATUSES, IN_PROGRESS_PIPELINE_STATUSES, PLACED_PIPELINE_STATUSES } from "../constants";
import { placedYears } from "../rules";
import type { PlacedSummary } from "../types";
import { sqlList } from "./sql";

/**
 * Workers placed with each employer. Send your CV: a CV that reached Departed with this employer
 * (cv_submissions.placed_organization_id), in the year it travelled (statusChangedAt, or createdAt for imported rows,
 * as returning-workers departedAt()) in the office time zone. Hiring pipeline: placements joined, completed or needing a
 * replacement, in the year of joinedOn (else placedOn). The two are shown side by side, never merged per person.
 */

export function emptyPlaced(): PlacedSummary {
  return { byYear: [], total: 0, thisYear: 0, cvInProgress: 0, pipelineInProgress: 0, replacementsNeeded: 0, lastPlacedAt: null };
}

type CvRow = { organization_id: string; departed: boolean; year: number | null; n: number; last: string | null };

type Acc = { cvYears: Map<number, number>; pipelineYears: Map<number, number>; cvInProgress: number; pipelineInProgress: number; replacementsNeeded: number; last: number | null };

const PLACED = new Set<string>(PLACED_PIPELINE_STATUSES);
const add = (map: Map<number, number>, year: number, n: number) => map.set(year, (map.get(year) ?? 0) + n);
const later = (a: number | null, b: number) => (a === null || b > a ? b : a);

export async function placedByOrg(orgIds: readonly string[], timeZone: string, thisYear: number): Promise<Map<string, PlacedSummary>> {
  const out = new Map<string, PlacedSummary>();
  if (!orgIds.length) return out;
  const pipelineYear = sql<number>`extract(year from coalesce(${placements.joinedOn}, ${placements.placedOn}))::int`;
  // The year is grouped by position: the time zone is a parameter, and a repeated parameter is a different expression.
  const [cvResult, pipelineRows] = await Promise.all([
    db.execute<CvRow>(sql`
      select placed_organization_id as organization_id, status = 'departed' as departed,
        case when status = 'departed' then extract(year from (coalesce(status_changed_at, created_at) at time zone ${timeZone}))::int end as year,
        count(*)::int as n,
        max(coalesce(status_changed_at, created_at)) as last
      from cv_submissions
      where placed_organization_id in ${sqlList(orgIds)} and status in ${sqlList(["departed", ...IN_PROGRESS_CV_STATUSES])}
      group by 1, 2, 3`),
    db
      .select({ organizationId: placements.organizationId, status: placements.status, year: pipelineYear, n: count(), last: sql<string>`max(coalesce(${placements.joinedOn}, ${placements.placedOn}))` })
      .from(placements)
      .where(and(inArray(placements.organizationId, [...orgIds]), inArray(placements.status, [...PLACED_PIPELINE_STATUSES, ...IN_PROGRESS_PIPELINE_STATUSES])))
      .groupBy(placements.organizationId, placements.status, pipelineYear),
  ]);

  const acc = new Map<string, Acc>();
  const entry = (organizationId: string): Acc => {
    let a = acc.get(organizationId);
    if (!a) {
      a = { cvYears: new Map(), pipelineYears: new Map(), cvInProgress: 0, pipelineInProgress: 0, replacementsNeeded: 0, last: null };
      acc.set(organizationId, a);
    }
    return a;
  };
  for (const r of cvResult.rows) {
    const a = entry(r.organization_id);
    if (r.departed && r.year !== null) {
      add(a.cvYears, r.year, r.n);
      if (r.last) a.last = later(a.last, new Date(r.last).getTime());
    } else {
      a.cvInProgress += r.n;
    }
  }
  for (const r of pipelineRows) {
    if (!r.organizationId) continue;
    const a = entry(r.organizationId);
    if (PLACED.has(r.status)) {
      add(a.pipelineYears, r.year, r.n);
      if (r.status === "replacement_required") a.replacementsNeeded += r.n;
      a.last = later(a.last, new Date(`${r.last}T00:00:00.000Z`).getTime());
    } else {
      a.pipelineInProgress += r.n;
    }
  }

  for (const [organizationId, a] of acc) {
    const byYear = placedYears(a.cvYears, a.pipelineYears);
    out.set(organizationId, {
      byYear,
      total: byYear.reduce((sum, y) => sum + y.total, 0),
      thisYear: byYear.find((y) => y.year === thisYear)?.total ?? 0,
      cvInProgress: a.cvInProgress,
      pipelineInProgress: a.pipelineInProgress,
      replacementsNeeded: a.replacementsNeeded,
      lastPlacedAt: a.last === null ? null : new Date(a.last),
    });
  }
  return out;
}
