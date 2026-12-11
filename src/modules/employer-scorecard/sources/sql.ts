import "server-only";

import { sql, type SQL, type SQLWrapper } from "drizzle-orm";

/**
 * Small SQL helpers shared by the scorecard sources. Every source reads one table group for many employers at once
 * (grouped by employer), so the list and a single scorecard run the same queries.
 */

/** Per employer: the CV ids that count as "a worker with a problem" in one source. */
export type ProblemCvIds = Map<string, Set<string>>;

/** A source's per-employer summaries plus its problem CV ids in the counted months. */
export type SourceResult<T> = { byOrg: Map<string, T>; problemCvIds: ProblemCvIds };

/** count(*) of the grouped rows matching a condition. */
export function countWhere(condition: SQL): SQL<number> {
  return sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
}

/** Distinct CV ids (as text) of the grouped rows matching a condition; null when none match. */
export function cvIdsWhere(cvId: SQLWrapper, condition: SQL): SQL<string[] | null> {
  return sql<string[] | null>`array_agg(distinct ${cvId}::text) filter (where ${condition})`;
}

/** A numeric aggregate (avg, max, sum) as a number, keeping null. */
export function toNumberOrNull(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}

/** Adds CV ids to an employer's set. */
export function addCvIds(map: ProblemCvIds, organizationId: string, ids: readonly string[] | null): void {
  if (!ids?.length) return;
  const set = map.get(organizationId) ?? new Set<string>();
  for (const id of ids) set.add(id);
  map.set(organizationId, set);
}

/** A parenthesised parameter list for `in (...)` in raw SQL (callers never pass an empty list). */
export function sqlList(values: readonly string[]): SQL {
  return sql`(${sql.join(
    values.map((v) => sql`${v}`),
    sql`, `,
  )})`;
}
