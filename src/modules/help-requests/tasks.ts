import { z } from "zod";

import type { TaskHandlers } from "@/server/tasks/types";

const payloadSchema = z.object({ helpRequestId: z.uuid() });

/**
 * help_requests.remind (one-off, enqueued when a request is created to run after help_requests.remind_after_minutes):
 * reminds every candidates.manage holder and the business inbox once if nobody took the request.
 */
export const tasks: TaskHandlers = {
  "help_requests.remind": async (payload, ctx) => {
    const parsed = payloadSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.log("help_requests.remind skipped: bad payload");
      return;
    }
    const { remindIfUnattended } = await import("./service");
    const reminded = await remindIfUnattended(parsed.data.helpRequestId);
    ctx.log("help_requests.remind finished", { reminded });
  },
};
