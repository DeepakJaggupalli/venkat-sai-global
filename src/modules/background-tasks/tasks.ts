import "server-only";

import { lt } from "drizzle-orm";

import { db } from "@/db";
import { taskRuns } from "@/db/schema";
import { getSetting } from "@/modules/settings";
import type { TaskHandlers } from "@/server/tasks/types";

/**
 * background_tasks.cleanup (daily, no switch: deletion always runs): delete scheduled task runs older than
 * background_tasks.history_days (at least 7 days).
 */
export const tasks: TaskHandlers = {
  "background_tasks.cleanup": async (_payload, ctx) => {
    const keepDays = Math.max(7, await getSetting("background_tasks.history_days"));
    const cutoff = new Date(Date.now() - keepDays * 24 * 3600_000);
    const result = await db.delete(taskRuns).where(lt(taskRuns.startedAt, cutoff));
    ctx.log("background_tasks.cleanup finished", { rows: result.rowCount ?? 0, keepDays });
  },
};
