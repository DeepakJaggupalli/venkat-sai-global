import { recurringTaskSwitchedOff } from "@/server/tasks/feature-check";
import type { TaskHandlers } from "@/server/tasks/types";

export const EXPORTS_WEEKLY_TASK = "exports.weekly";

/**
 * exports.weekly (hourly): sends the weekly export links on the day and hour each schedule sets (India time); nothing
 * while exports.schedules is off. Counts only in the log.
 */
export const tasks: TaskHandlers = {
  [EXPORTS_WEEKLY_TASK]: async (_payload, ctx) => {
    if (await recurringTaskSwitchedOff(EXPORTS_WEEKLY_TASK, ctx)) return;
    const { runWeeklyExports } = await import("./schedules");
    const summary = await runWeeklyExports();
    ctx.log("exports.weekly finished", summary);
  },
};
