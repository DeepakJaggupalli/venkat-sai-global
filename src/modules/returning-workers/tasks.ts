import type { TaskHandlers } from "@/server/tasks/types";

/**
 * returning_workers.daily: first the retention rules, which run while the switch is off too (open rows nobody touched
 * for a year are closed as expired; closed rows are deleted a year after closing), then the contract-end reminders
 * before a recorded end date (switch on and the setting above 0).
 */
export const tasks: TaskHandlers = {
  "returning_workers.daily": async (_payload, ctx) => {
    const { runReturningWorkersDaily } = await import("./service");
    const summary = await runReturningWorkersDaily();
    ctx.log("returning_workers.daily finished", summary);
  },
};
