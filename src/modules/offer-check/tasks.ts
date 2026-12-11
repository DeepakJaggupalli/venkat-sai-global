import type { TaskHandlers } from "@/server/tasks/types";

/**
 * offer_check.purge (daily): clear the worker's contact details and their own text from offer checks resolved or
 * closed more than offer_check.keep_days ago. It runs even while site.offer_check is off, because stored personal
 * data must still be deleted on time.
 */
export const tasks: TaskHandlers = {
  "offer_check.purge": async (_payload, ctx) => {
    const { purgeClosedOfferChecks } = await import("./service");
    const result = await purgeClosedOfferChecks();
    ctx.log("offer_check.purge finished", result);
  },
};
