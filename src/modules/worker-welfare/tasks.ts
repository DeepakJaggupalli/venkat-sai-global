import type { TaskHandlers } from "@/server/tasks/types";

/**
 * worker_welfare.daily (every 60 minutes; no switch on the schedule row because it serves two): the insurance digest
 * once a day while ops.welfare_reminders is on, and stale emergency case reminders while ops.emergency_alerts is on.
 * Each part checks its own switches (alerts.ts). Both parts always run: a failing digest never holds back the stale
 * case reminders (the task still fails afterwards, so it is retried).
 */
export const tasks: TaskHandlers = {
  "worker_welfare.daily": async (_payload, ctx) => {
    const { runInsuranceDigest, runStaleCaseReminders } = await import("./alerts");
    const [digest, stale] = await Promise.allSettled([runInsuranceDigest(), runStaleCaseReminders()]);
    ctx.log("worker_welfare.daily finished", {
      digest: digest.status === "fulfilled" ? digest.value : "failed",
      stale: stale.status === "fulfilled" ? stale.value : "failed",
    });
    for (const part of [digest, stale]) if (part.status === "rejected") throw part.reason;
  },
};
