import type { TaskHandlers } from "@/server/tasks/types";

/**
 * live_chat.purge (daily): chats with no message for a day close as "no reply", and closed chats older than
 * live_chat.keep_days are deleted with their messages. Runs while the switch is off too (privacy deletion).
 */
export const tasks: TaskHandlers = {
  "live_chat.purge": async (_payload, ctx) => {
    const { purgeLiveChats } = await import("./service");
    const summary = await purgeLiveChats();
    ctx.log("live_chat.purge finished", summary);
  },
};
