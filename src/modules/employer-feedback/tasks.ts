import { recurringTaskSwitchedOff } from "@/server/tasks/feature-check";
import type { TaskHandlers } from "@/server/tasks/types";

/** employer_feedback.create (daily): ask employers for feedback on workers placed some months ago. */
export const tasks: TaskHandlers = {
  "employer_feedback.create": async (_payload, ctx) => {
    if (await recurringTaskSwitchedOff("employer_feedback.create", ctx)) return;
    const { ensureFeedbackRequests } = await import("./service");
    const created = await ensureFeedbackRequests();
    ctx.log("employer_feedback.create finished", { created });
  },
};
