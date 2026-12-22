import { recurringTaskSwitchedOff } from "@/server/tasks/feature-check";
import type { TaskHandlers } from "@/server/tasks/types";

/**
 * duplicates.finalise (daily): CV merges whose undo window (duplicates.undo_days) is over become final. Skipped while
 * ops.duplicate_merge is off (statuses then catch up on the first run after it is on; undo itself always checks the date).
 */
export const tasks: TaskHandlers = {
  "duplicates.finalise": async (_payload, ctx) => {
    if (await recurringTaskSwitchedOff("duplicates.finalise", ctx)) return;
    const { finaliseDueMerges } = await import("./service");
    const summary = await finaliseDueMerges();
    ctx.log("duplicates.finalise finished", summary);
  },
};
