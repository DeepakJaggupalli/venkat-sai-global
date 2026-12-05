import type { TaskHandlers } from "@/server/tasks/types";

/**
 * staff_check.purge_reports (daily): clear the reporter's contact details and delete the screenshots of fake job
 * reports resolved or closed more than staff_check.report_keep_days ago. It runs even while site.staff_check is off,
 * because stored personal data must still be deleted on time.
 */
export const tasks: TaskHandlers = {
  "staff_check.purge_reports": async (_payload, ctx) => {
    const { purgeClosedFraudReports } = await import("./service");
    const result = await purgeClosedFraudReports();
    ctx.log("staff_check.purge_reports finished", result);
  },
};
