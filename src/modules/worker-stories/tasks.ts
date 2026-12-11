import type { TaskHandlers } from "@/server/tasks/types";

/**
 * worker_stories.daily: wording changes the worker did not answer close as "no answer", old rejected and withdrawn
 * stories are deleted, and unused story photos are removed (retention.ts). Runs while the switch is off too.
 */
export const tasks: TaskHandlers = {
  "worker_stories.daily": async (_payload, ctx) => {
    const { runWorkerStoriesDaily } = await import("./retention");
    const summary = await runWorkerStoriesDaily();
    ctx.log("worker_stories.daily finished", summary);
  },
};
