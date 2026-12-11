import type { TaskHandlers } from "@/server/tasks/types";

/**
 * salary_checks.daily: closes months nobody answered within 35 days and deletes rows 24 months after their salary
 * month (both also while the switch is off), then asks every worker abroad about the month before once the day from
 * Settings has come (switch on). Counts only in the log.
 */
export const tasks: TaskHandlers = {
  "salary_checks.daily": async (_payload, ctx) => {
    const { runSalaryChecksDaily } = await import("./service");
    const summary = await runSalaryChecksDaily();
    ctx.log("salary_checks.daily finished", summary);
  },
};
