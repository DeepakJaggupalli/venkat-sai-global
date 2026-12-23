import { featureSwitchedOff, recurringTaskSwitchedOff } from "@/server/tasks/feature-check";
import type { TaskHandlers } from "@/server/tasks/types";

/**
 * online_interviews.reminders (every 15 minutes, switch ops.online_interview_reminders): the staff in-app reminder
 * and the employer email before an online interview day starts, each once. Skips while a switch is off. Counts only
 * in the log.
 */
export const tasks: TaskHandlers = {
  "online_interviews.reminders": async (_payload, ctx) => {
    if (await recurringTaskSwitchedOff("online_interviews.reminders", ctx)) return;
    if (await featureSwitchedOff("ops.interview_days", ctx, "online_interviews.reminders")) return;
    const { sendDueReminders } = await import("./service");
    const summary = await sendDueReminders();
    ctx.log("online_interviews.reminders finished", summary);
  },
};
