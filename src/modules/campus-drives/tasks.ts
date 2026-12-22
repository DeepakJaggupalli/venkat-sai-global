import type { TaskHandlers } from "@/server/tasks/types";

/**
 * campus_drives.purge (daily): deletes students' link sign-ups (names, phone numbers, results) of drives that ended
 * more than campus_drives.keep_days ago (service.ts). A privacy task: it runs while the switches are off too.
 */
export const tasks: TaskHandlers = {
  "campus_drives.purge": async (_payload, ctx) => {
    const { purgeCampusSignups } = await import("./service");
    const summary = await purgeCampusSignups();
    ctx.log("campus_drives.purge finished", summary);
  },
};
