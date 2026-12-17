import type { TaskHandlers } from "@/server/tasks/types";

/**
 * callbacks.daily: open requests left for more than 30 days close as "no answer", and closed requests older than
 * callbacks.keep_days are deleted (service.ts). Runs while the switch is off too.
 */
export const tasks: TaskHandlers = {
  "callbacks.daily": async (_payload, ctx) => {
    const { runCallbacksDaily } = await import("./service");
    const summary = await runCallbacksDaily();
    ctx.log("callbacks.daily finished", summary);
  },
};
