import { recurringTaskSwitchedOff } from "@/server/tasks/feature-check";
import type { TaskHandlers } from "@/server/tasks/types";

import { OWNER_REPORT_EMAIL_TASK } from "./schemas";

/**
 * owner_report.weekly_email (daily): on Mondays, India time, emails last week's report to the staff chosen on
 * /admin/reports/weekly/email; does nothing on other days or while it is switched off. Counts only in the log.
 */
export const tasks: TaskHandlers = {
  [OWNER_REPORT_EMAIL_TASK]: async (_payload, ctx) => {
    if (await recurringTaskSwitchedOff(OWNER_REPORT_EMAIL_TASK, ctx)) return;
    const { runOwnerReportEmail } = await import("./service");
    const summary = await runOwnerReportEmail();
    ctx.log("owner_report.weekly_email finished", summary);
  },
};
