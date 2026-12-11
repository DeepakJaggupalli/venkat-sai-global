import type { TaskHandlers } from "@/server/tasks/types";

/**
 * document_requests.daily: open requests past their time become expired and closed requests older than
 * document_requests.keep_days are deleted with their never-accepted uploads (both while the switch is off too); while
 * it is on, People Portal accounts get the in-app and email reminders.
 */
export const tasks: TaskHandlers = {
  "document_requests.daily": async (_payload, ctx) => {
    const { runDocumentRequestsDaily } = await import("./service");
    const summary = await runDocumentRequestsDaily();
    ctx.log("document_requests.daily finished", summary);
  },
};
