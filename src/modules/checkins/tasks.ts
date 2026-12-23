import { recurringTaskSwitchedOff } from "@/server/tasks/feature-check";
import type { TaskHandlers } from "@/server/tasks/types";

/**
 * checkins.create (daily): make the safety check-ins for workers who travelled (the classic 7 and 30 days, or the care
 * after flying arrival and month 1, 3 and 6 check-ins), then tell workers with a linked People Portal account that a
 * care check-in is due (care.notify; skipped while switched off).
 */
export const tasks: TaskHandlers = {
  "checkins.create": async (_payload, ctx) => {
    if (await recurringTaskSwitchedOff("checkins.create", ctx)) return;
    const { ensureCheckins } = await import("./service");
    const { notifyDueCareCheckins } = await import("./care");
    const created = await ensureCheckins();
    const told = await notifyDueCareCheckins();
    ctx.log("checkins.create finished", { created, told });
  },
};
