import type { TaskHandlers } from "@/server/tasks/types";

/** checkins.create (daily): make the 7-day and 30-day safety check-ins for workers who travelled. */
export const tasks: TaskHandlers = {
  "checkins.create": async (_payload, ctx) => {
    const { ensureCheckins } = await import("./service");
    const created = await ensureCheckins();
    ctx.log("checkins.create finished", { created });
  },
};
