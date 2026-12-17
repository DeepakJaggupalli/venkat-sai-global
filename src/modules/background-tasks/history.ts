import "server-only";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { taskRuns, type TaskRunOutcome } from "@/db/schema";
import { logger } from "@/lib/logger";
import { RECURRING_TASKS } from "@/server/tasks/schedule";

/**
 * Run history of scheduled tasks (system.task_history). The task processor calls recordTaskRun after every attempt of
 * a RECURRING_TASKS type. Only ids, times, the outcome and the first line of the error are kept (no personal data, no
 * stack). It never throws, so recording can never change a task's outcome.
 */

const RECURRING_TYPES: ReadonlySet<string> = new Set(RECURRING_TASKS.map((t) => t.type));
const MAX_ERROR = 500;

export type TaskRunRecord = {
  jobId: number;
  type: string;
  payload: Record<string, unknown>;
  attempt: number;
  /** The processor's outcome: "retried" is recorded as failed (it will be tried again). */
  outcome: "succeeded" | "retried" | "dead";
  /** Epoch ms when the handler started. */
  startedAt: number;
  error?: unknown;
};

/** First line of an error without the stack, at most 500 characters. */
export function firstErrorLine(error: unknown): string | null {
  if (error === undefined || error === null) return null;
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const line = text.split("\n")[0]!.trim();
  return line ? line.slice(0, MAX_ERROR) : null;
}

const requesterSchema = z.uuid();

export async function recordTaskRun(run: TaskRunRecord): Promise<void> {
  if (!RECURRING_TYPES.has(run.type)) return;
  try {
    const { isFeatureEnabled } = await import("@/modules/settings");
    if (!(await isFeatureEnabled("system.task_history"))) return;
    const finishedAt = new Date();
    const manual = run.payload.manual === true;
    const requester = manual ? requesterSchema.safeParse(run.payload.requestedByUserId) : null;
    const outcome: TaskRunOutcome = run.outcome === "retried" ? "failed" : run.outcome;
    await db.insert(taskRuns).values({
      taskType: run.type,
      jobId: run.jobId,
      trigger: manual ? "manual" : "schedule",
      outcome,
      attempt: Math.max(1, run.attempt),
      startedAt: new Date(run.startedAt),
      finishedAt,
      durationMs: Math.max(0, finishedAt.getTime() - run.startedAt),
      error: outcome === "succeeded" ? null : firstErrorLine(run.error),
      // A staff account deleted since "Run now" was pressed leaves the run without a requester.
      requestedByUserId: requester?.success ? sql`(select id from users where id = ${requester.data})` : null,
    });
  } catch (error) {
    logger.warn("Could not record a scheduled task run", { taskId: run.jobId, type: run.type, error });
  }
}
