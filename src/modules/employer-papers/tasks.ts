import { recurringTaskSwitchedOff } from "@/server/tasks/feature-check";
import type { TaskHandlers } from "@/server/tasks/types";

/** employer_papers.expiry_alerts (daily): tell staff about employer papers that expire soon or have just expired. */
export const tasks: TaskHandlers = {
  "employer_papers.expiry_alerts": async (_payload, ctx) => {
    if (await recurringTaskSwitchedOff("employer_papers.expiry_alerts", ctx)) return;
    const { runEmployerPaperExpiryAlerts } = await import("./alerts");
    const summary = await runEmployerPaperExpiryAlerts();
    ctx.log("employer_papers.expiry_alerts finished", summary);
  },
};
