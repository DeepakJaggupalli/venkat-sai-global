import type { TaskHandlers } from "@/server/tasks/types";

/**
 * worker_questions.purge (daily): declines questions left waiting past worker_questions.keep_days, clears the worker's
 * words from unpublished questions past the keep period and deletes the empty rows 30 days later (service.ts). A
 * privacy task: it runs while the switches are off too.
 */
export const tasks: TaskHandlers = {
  "worker_questions.purge": async (_payload, ctx) => {
    const { purgeWorkerQuestions } = await import("./service");
    const summary = await purgeWorkerQuestions();
    ctx.log("worker_questions.purge finished", summary);
  },
};
