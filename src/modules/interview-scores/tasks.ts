import type { TaskHandlers } from "@/server/tasks/types";

/**
 * interview_scores.daily: deletes the score sheets (scores, decisions, notes, interviewer names) of interview days
 * older than interview_scores.keep_months. The result staff applied stays on the booking. Runs also while the switch
 * is off (retention). Counts only in the log.
 */
export const tasks: TaskHandlers = {
  "interview_scores.daily": async (_payload, ctx) => {
    const { deleteOldScores } = await import("./service");
    const summary = await deleteOldScores();
    ctx.log("interview_scores.daily finished", summary);
  },
};
