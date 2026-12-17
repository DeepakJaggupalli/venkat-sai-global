import "server-only";

import { and, count, desc, eq, gte, inArray, sql } from "drizzle-orm";

import type { FeatureKey } from "@/config/features";
import { db } from "@/db";
import { backgroundJobs, taskRuns, users, type TaskRunOutcome, type TaskRunTrigger } from "@/db/schema";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { isFeatureEnabled } from "@/modules/settings";
import { taskHandlers } from "@/server/tasks/registry";
import { RECURRING_TASKS } from "@/server/tasks/schedule";
import { recurringDedupeKey, scheduleBucket } from "@/server/tasks/scheduler";

import { isDeletionTask, loadPauses, type TaskPause } from "./pauses";

/** Reads for the Scheduled tasks page (system.jobs). */

const RECURRING_TYPES = RECURRING_TASKS.map((t) => t.type);
const WEEK_MS = 7 * 24 * 3600_000;

export type LastRunStatus = TaskRunOutcome | "queued" | "running";

export type ScheduledTaskLastRun = {
  /** When it started (task history) or, from the task queue, when it finished or was due. */
  at: Date;
  durationMs: number | null;
  status: LastRunStatus;
  trigger: TaskRunTrigger | null;
  error: string | null;
  /** "history" = task_runs; "queue" = the latest background_jobs row (before the history was switched on). */
  source: "history" | "queue";
};

export type ScheduledTaskState = "on" | "switched_off" | "paused" | "no_handler";

export type ScheduledTask = {
  type: string;
  description: string;
  everyMinutes: number;
  feature: FeatureKey | null;
  state: ScheduledTaskState;
  hasHandler: boolean;
  deletesData: boolean;
  pause: TaskPause | null;
  runningNow: boolean;
  lastRun: ScheduledTaskLastRun | null;
  /** Next scheduled run; null while switched off, paused until resumed or without a handler. */
  nextRun: Date | null;
  /** True when the next run happens at the scheduler's next tick (this interval has not run yet). */
  dueNow: boolean;
  week: Record<TaskRunOutcome, number>;
};

/**
 * When the scheduler next enqueues a task, from `from` (now, or the end of a pause): at its first tick in an interval
 * that has not been queued yet (dedupe key type:bucket), else at the start of the next interval.
 */
export function nextRunAt(everyMinutes: number, now: Date, from: Date, currentQueued: boolean): Date {
  const every = Math.floor(everyMinutes);
  const nowBucket = scheduleBucket(now, every);
  const fromBucket = scheduleBucket(from, every);
  if (fromBucket > nowBucket || !currentQueued) return from;
  return new Date((nowBucket + 1) * every * 60_000);
}

export async function listScheduledTasks(now: Date = new Date()): Promise<ScheduledTask[]> {
  const currentKeys = RECURRING_TASKS.map((t) => recurringDedupeKey(t, now));
  const weekAgo = new Date(now.getTime() - WEEK_MS);
  const [lastRuns, lastJobs, running, queuedKeys, weekCounts, pauses, switches] = await Promise.all([
    db
      .selectDistinctOn([taskRuns.taskType], {
        type: taskRuns.taskType,
        startedAt: taskRuns.startedAt,
        durationMs: taskRuns.durationMs,
        outcome: taskRuns.outcome,
        trigger: taskRuns.trigger,
        error: taskRuns.error,
      })
      .from(taskRuns)
      .where(inArray(taskRuns.taskType, RECURRING_TYPES))
      .orderBy(taskRuns.taskType, desc(taskRuns.startedAt)),
    db
      .selectDistinctOn([backgroundJobs.type], {
        type: backgroundJobs.type,
        status: backgroundJobs.status,
        at: sql<Date>`coalesce(${backgroundJobs.completedAt}, ${backgroundJobs.runAt})`.mapWith((v: string | Date) => new Date(v)),
        lastError: backgroundJobs.lastError,
      })
      .from(backgroundJobs)
      .where(inArray(backgroundJobs.type, RECURRING_TYPES))
      .orderBy(backgroundJobs.type, desc(backgroundJobs.createdAt)),
    db
      .selectDistinct({ type: backgroundJobs.type })
      .from(backgroundJobs)
      .where(and(inArray(backgroundJobs.type, RECURRING_TYPES), eq(backgroundJobs.status, "running"))),
    db.select({ key: backgroundJobs.dedupeKey }).from(backgroundJobs).where(inArray(backgroundJobs.dedupeKey, currentKeys)),
    db
      .select({ type: taskRuns.taskType, outcome: taskRuns.outcome, value: count() })
      .from(taskRuns)
      .where(and(inArray(taskRuns.taskType, RECURRING_TYPES), gte(taskRuns.startedAt, weekAgo)))
      .groupBy(taskRuns.taskType, taskRuns.outcome),
    loadPauses(now),
    Promise.all(RECURRING_TASKS.map((t) => (t.feature ? isFeatureEnabled(t.feature) : Promise.resolve(true)))),
  ]);

  const historyByType = new Map(lastRuns.map((r) => [r.type, r]));
  const jobByType = new Map(lastJobs.map((r) => [r.type, r]));
  const runningTypes = new Set(running.map((r) => r.type));
  const queued = new Set(queuedKeys.map((r) => r.key));

  return RECURRING_TASKS.map((t, i) => {
    const hasHandler = Boolean(taskHandlers[t.type]);
    const pause = pauses.get(t.type) ?? null;
    const state: ScheduledTaskState = !hasHandler ? "no_handler" : !switches[i] ? "switched_off" : pause ? "paused" : "on";
    const history = historyByType.get(t.type);
    const job = jobByType.get(t.type);
    const lastRun: ScheduledTaskLastRun | null = history
      ? { at: history.startedAt, durationMs: history.durationMs, status: history.outcome, trigger: history.trigger, error: history.error, source: "history" }
      : job
        ? { at: job.at, durationMs: null, status: job.status, trigger: null, error: job.lastError?.split("\n")[0]?.slice(0, 500) ?? null, source: "queue" }
        : null;
    const currentQueued = queued.has(currentKeys[i]!);
    let nextRun: Date | null = null;
    if (state === "on") nextRun = nextRunAt(t.everyMinutes, now, now, currentQueued);
    else if (state === "paused" && pause?.until) nextRun = nextRunAt(t.everyMinutes, now, pause.until, currentQueued);
    const week: Record<TaskRunOutcome, number> = { succeeded: 0, failed: 0, dead: 0 };
    for (const c of weekCounts) if (c.type === t.type) week[c.outcome] = c.value;
    return {
      type: t.type,
      description: t.description,
      everyMinutes: t.everyMinutes,
      feature: t.feature ?? null,
      state,
      hasHandler,
      deletesData: isDeletionTask(t.type),
      pause,
      runningNow: runningTypes.has(t.type),
      lastRun,
      nextRun,
      dueNow: nextRun !== null && nextRun.getTime() <= now.getTime(),
      week,
    };
  });
}

export type TaskRunListRow = {
  id: string;
  taskType: string;
  jobId: number | null;
  trigger: TaskRunTrigger;
  outcome: TaskRunOutcome;
  attempt: number;
  startedAt: Date;
  durationMs: number;
  error: string | null;
  requestedBy: string | null;
};

export type TaskRunFilters = { type?: string; outcome?: TaskRunOutcome; trigger?: TaskRunTrigger };

/** One page of the run history, newest first. */
export async function listTaskRuns(f: TaskRunFilters, page: PageQuery): Promise<Paginated<TaskRunListRow>> {
  const where = and(
    f.type ? eq(taskRuns.taskType, f.type) : undefined,
    f.outcome ? eq(taskRuns.outcome, f.outcome) : undefined,
    f.trigger ? eq(taskRuns.trigger, f.trigger) : undefined,
  );
  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: taskRuns.id,
        taskType: taskRuns.taskType,
        jobId: taskRuns.jobId,
        trigger: taskRuns.trigger,
        outcome: taskRuns.outcome,
        attempt: taskRuns.attempt,
        startedAt: taskRuns.startedAt,
        durationMs: taskRuns.durationMs,
        error: taskRuns.error,
        requestedBy: users.displayName,
      })
      .from(taskRuns)
      .leftJoin(users, eq(users.id, taskRuns.requestedByUserId))
      .where(where)
      .orderBy(desc(taskRuns.startedAt), desc(taskRuns.id))
      .limit(page.pageSize)
      .offset(page.offset),
    db.select({ value: count() }).from(taskRuns).where(where),
  ]);
  return paginated(rows, total?.value ?? 0, page);
}
