import "server-only";

import { and, asc, eq, sql, type SQL } from "drizzle-orm";

import type { FeatureKey } from "@/config/features";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { OPEN_TASK_STATUSES } from "@/modules/operations/task-rules";
import type { CountPair, ReportRange } from "@/modules/owner-report/types";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { emptyValues, STAFF_PERFORMANCE_PERMISSIONS, visibleStaffMetrics, type StaffMetricDef, type StaffMetricKey, type StaffPerformanceRow } from "./metrics";

/**
 * Reads of the staff performance page. Same style as the owner report: one scan per source table covers the period
 * and the period before (count(*) filter (where ...)), here grouped by the column that names the staff member. A column
 * whose feature is switched off never runs its query. Only counts and staff names leave here: no candidate data.
 */

/** Per column, per staff member id. */
type ByActor = Map<StaffMetricKey, Map<string, CountPair>>;

/** One number of a two-period scan: count(*) by default, or a sum, or a distinct count, optionally of matching rows only. */
type Spec = { key: StaffMetricKey; when?: SQL; sum?: SQL; distinct?: SQL };

const num = (v: unknown): number => (v == null ? 0 : Number(v));

function aggregate(spec: Spec, period: SQL): SQL {
  const filter = spec.when ? sql`(${spec.when}) and ${period}` : period;
  if (spec.sum) return sql`coalesce(sum(${spec.sum}) filter (where ${filter}), 0)`;
  if (spec.distinct) return sql`count(distinct ${spec.distinct}) filter (where ${filter})`;
  return sql`count(*) filter (where ${filter})`;
}

/** The numbers of `specs` per actor for the period and the period before, in one scan of `from` by the time column `col`. */
async function byActor(from: SQL, actor: SQL, col: SQL, r: ReportRange, want: (key: StaffMetricKey) => boolean, specs: Spec[], where?: SQL): Promise<ByActor> {
  const wanted = specs.filter((s) => want(s.key));
  if (!wanted.length) return new Map();
  const cur = sql`${col} >= ${r.from} and ${col} < ${r.to}`;
  const prev = sql`${col} >= ${r.prevFrom} and ${col} < ${r.prevTo}`;
  const columns = sql.join(
    wanted.flatMap((s, i) => [sql`${aggregate(s, cur)} as ${sql.raw(`c${i}`)}`, sql`${aggregate(s, prev)} as ${sql.raw(`p${i}`)}`]),
    sql`, `,
  );
  const result = await db.execute<Record<string, unknown>>(sql`
    select ${actor} as actor, ${columns} from ${from}
    where ${col} >= ${r.prevFrom} and ${col} < ${r.to} and ${actor} is not null${where ? sql` and ${where}` : sql``}
    group by ${actor}`);
  return new Map(wanted.map((s, i) => [s.key, new Map(result.rows.map((row) => [String(row.actor), { current: num(row[`c${i}`]), previous: num(row[`p${i}`]) }]))]));
}

/** Open tasks past their due time right now, per assignee ("now": no comparison). */
async function overdueNow(want: (key: StaffMetricKey) => boolean, now: Date): Promise<ByActor> {
  if (!want("tasks_overdue")) return new Map();
  const open = sql.join(
    OPEN_TASK_STATUSES.map((s) => sql`${s}`),
    sql`, `,
  );
  const result = await db.execute<{ actor: string; n: unknown }>(sql`
    select assigned_to_user_id as actor, count(*) as n from tasks
    where assigned_to_user_id is not null and status in (${open}) and due_at < ${now}
    group by assigned_to_user_id`);
  return new Map([["tasks_overdue", new Map(result.rows.map((row) => [String(row.actor), { current: num(row.n), previous: 0 }]))]]);
}

/** Audit actions this page reads (each by a staff actor; distinct records, so a record saved twice counts once). */
const AUDIT = {
  cvCreated: "cv_submission.created",
  callbackOutcome: "callback.outcome_logged",
  interviewScheduled: "interview.scheduled",
} as const;

function auditScan(r: ReportRange, want: (key: StaffMetricKey) => boolean): Promise<ByActor> {
  const actions = [want("cvs_added") ? AUDIT.cvCreated : null, want("callbacks") ? AUDIT.callbackOutcome : null, want("interviews") ? AUDIT.interviewScheduled : null].filter(
    (a): a is (typeof AUDIT)[keyof typeof AUDIT] => a !== null,
  );
  if (!actions.length) return Promise.resolve(new Map());
  const list = sql.join(
    actions.map((a) => sql`${a}`),
    sql`, `,
  );
  return byActor(
    sql`audit_logs`,
    sql`actor_user_id`,
    sql`occurred_at`,
    r,
    want,
    [
      { key: "cvs_added", when: sql`action = ${AUDIT.cvCreated} and entity_type = 'cv_submission'`, distinct: sql`entity_id` },
      { key: "callbacks", when: sql`action = ${AUDIT.callbackOutcome} and entity_type = 'callback_request'`, distinct: sql`entity_id` },
      { key: "interviews", when: sql`action = ${AUDIT.interviewScheduled} and entity_type = 'interview'`, distinct: sql`entity_id` },
    ],
    sql`actor_type = 'staff' and action in (${list})`,
  );
}

/** Adds the per-person numbers of the same column from several sources (only "CVs added" has two: imports and one by one). */
function merge(parts: ByActor[]): ByActor {
  const out: ByActor = new Map();
  for (const part of parts) {
    for (const [key, people] of part) {
      const target = out.get(key) ?? new Map<string, CountPair>();
      for (const [userId, pair] of people) {
        const had = target.get(userId) ?? { current: 0, previous: 0 };
        target.set(userId, { current: had.current + pair.current, previous: had.previous + pair.previous });
      }
      out.set(key, target);
    }
  }
  return out;
}

async function loadCounts(r: ReportRange, want: (key: StaffMetricKey) => boolean, now: Date): Promise<ByActor> {
  const parts = await Promise.all([
    byActor(sql`cv_submission_stage_events`, sql`changed_by_user_id`, sql`created_at`, r, want, [
      // The first stage a CV gets on arrival (from_status null) is not a move.
      { key: "cvs_moved", when: sql`from_status is not null`, distinct: sql`submission_id` },
      { key: "cvs_selected", when: sql`to_status = 'selected'`, distinct: sql`submission_id` },
      { key: "departures", when: sql`to_status = 'departed'`, distinct: sql`submission_id` },
    ]),
    byActor(sql`cv_import_batches`, sql`created_by_user_id`, sql`created_at`, r, want, [{ key: "cvs_added", sum: sql`created_count` }]),
    byActor(sql`slot_bookings`, sql`created_by_user_id`, sql`created_at`, r, want, [{ key: "bookings" }], sql`source = 'staff' and status <> 'cancelled'`),
    byActor(sql`slot_bookings`, sql`outcome_by_user_id`, sql`outcome_at`, r, want, [{ key: "day_selected" }], sql`outcome = 'selected'`),
    byActor(sql`tasks`, sql`completed_by_user_id`, sql`completed_at`, r, want, [{ key: "tasks_done" }], sql`status = 'done'`),
    byActor(sql`help_requests`, sql`resolved_by_user_id`, sql`resolved_at`, r, want, [{ key: "help_closed" }]),
    byActor(sql`whatsapp_batch_recipients`, sql`opened_by_user_id`, sql`opened_at`, r, want, [{ key: "wa_opened" }]),
    auditScan(r, want),
    overdueNow(want, now),
  ]);
  return merge(parts);
}

export type StaffPerformanceReport = {
  range: ReportRange;
  /** The columns shown (switched-off features left out). */
  metrics: StaffMetricDef[];
  /** Active staff accounts, in name order, each with every column (zero when nothing was recorded). */
  rows: StaffPerformanceRow[];
  /** Columns whose list the viewer may open (the numbers link there). */
  linked: ReadonlySet<StaffMetricKey>;
  generatedAt: Date;
};

/** Active staff accounts (not suspended or closed), by name. */
async function activeStaff(): Promise<{ id: string; name: string }[]> {
  return db
    .select({ id: users.id, name: users.displayName })
    .from(users)
    .where(and(eq(users.isStaff, true), eq(users.status, "active")))
    .orderBy(asc(users.displayName), asc(users.id));
}

/**
 * The staff performance numbers for one period as `ctx` may see them (tasks.team and dashboard.view). Every active
 * staff account gets a row; work recorded for accounts that are no longer active is not shown.
 */
export async function getStaffPerformance(ctx: StaffContext, range: ReportRange, now: Date = new Date()): Promise<StaffPerformanceReport> {
  if (!staffCan(ctx, [...STAFF_PERFORMANCE_PERMISSIONS])) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  const on = await enabledFeatures();
  const metrics = visibleStaffMetrics((f: FeatureKey) => on.has(f));
  const keys = new Set(metrics.map((m) => m.key));
  const [staff, counts] = await Promise.all([activeStaff(), loadCounts(range, (key) => keys.has(key), now)]);
  const rows = staff.map((s) => {
    const values = emptyValues();
    for (const key of keys) {
      const pair = counts.get(key)?.get(s.id);
      if (pair) values[key] = pair;
    }
    return { userId: s.id, name: s.name, values };
  });
  const linked = new Set(metrics.filter((m) => m.href && staffCan(ctx, [...m.linkPermissions])).map((m) => m.key));
  return { range, metrics, rows, linked, generatedAt: now };
}
