import type { TaskHandlers } from "@/server/tasks/types";

/**
 * walkin_queue.daily: closes token queues left open after their day (waiting people become "not seen") and clears
 * first names, phone numbers and network hashes of tokens older than walkin_queue.keep_days. Runs also while the
 * switch is off (retention). Counts only in the log.
 */
export const tasks: TaskHandlers = {
  "walkin_queue.daily": async (_payload, ctx) => {
    const { runWalkinQueueDaily } = await import("./service");
    const summary = await runWalkinQueueDaily();
    ctx.log("walkin_queue.daily finished", summary);
  },
};
