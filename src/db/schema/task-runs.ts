/**
 * Run history of scheduled background tasks (system.task_panel, system.task_history). Layer 54 — references users
 * (core) only; imports nothing from a later layer.
 *
 * One row per finished run of a RECURRING_TASKS type (src/server/tasks/schedule.ts), written by the task processor
 * after each attempt: when it ran, how long it took, the outcome and the first line of the error. background_jobs rows
 * are purged by system.cleanup, so the history lives here (no FK to background_jobs). `requestedByUserId` is set for
 * "Run now" from the Command Centre. Error text never holds personal data (handlers log ids and counts only). Rows older
 * than background_tasks.history_days are deleted daily. Never seeded.
 */
import { sql } from "drizzle-orm";
import { bigint, check, index, integer, pgTable, smallint, text, uuid } from "drizzle-orm/pg-core";

import { createdAtOnly, pk, tstz } from "./_shared";
import { users } from "./core";

export const TASK_RUN_TRIGGERS = ["schedule", "manual"] as const;
export type TaskRunTrigger = (typeof TASK_RUN_TRIGGERS)[number];

/** succeeded; failed = will be tried again; dead = gave up after the last attempt. */
export const TASK_RUN_OUTCOMES = ["succeeded", "failed", "dead"] as const;
export type TaskRunOutcome = (typeof TASK_RUN_OUTCOMES)[number];

export const taskRuns = pgTable(
  "task_runs",
  {
    id: pk(),
    taskType: text().notNull(),
    /** background_jobs.id of the run (no FK: finished tasks are purged). */
    jobId: bigint({ mode: "number" }),
    trigger: text({ enum: TASK_RUN_TRIGGERS }).notNull().default("schedule"),
    outcome: text({ enum: TASK_RUN_OUTCOMES }).notNull(),
    attempt: smallint().notNull().default(1),
    startedAt: tstz().notNull(),
    finishedAt: tstz().notNull(),
    durationMs: integer().notNull(),
    /** First line of the error, at most 500 characters (no personal data). */
    error: text(),
    requestedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...createdAtOnly,
  },
  (t) => [
    index("task_runs_type_started_idx").on(t.taskType, t.startedAt),
    index("task_runs_started_idx").on(t.startedAt),
    index("task_runs_requested_by_idx").on(t.requestedByUserId),
    check("task_runs_type_len_chk", sql`char_length(${t.taskType}) between 1 and 100`),
    check("task_runs_duration_chk", sql`${t.durationMs} >= 0`),
    check("task_runs_attempt_chk", sql`${t.attempt} >= 1`),
    check("task_runs_error_len_chk", sql`${t.error} is null or char_length(${t.error}) <= 500`),
  ],
);

export type TaskRunRow = typeof taskRuns.$inferSelect;
