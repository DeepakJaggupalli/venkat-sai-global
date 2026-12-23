import { recurringTaskSwitchedOff } from "@/server/tasks/feature-check";
import type { TaskHandlers } from "@/server/tasks/types";

/**
 * compliance.daily (src/server/tasks/schedule.ts; switch ops.compliance): the compliance digest (skips itself while
 * ops.compliance_reminders is off) and the eMigrate expiry digest (skips itself while ops.emigrate_reminders is off).
 */
export const tasks: TaskHandlers = {
  "compliance.daily": async (_payload, ctx) => {
    if (await recurringTaskSwitchedOff("compliance.daily", ctx)) return;
    const { runComplianceDigest, runEmigrateExpiryDigest } = await import("./alerts");
    const compliance = await runComplianceDigest();
    const emigrate = await runEmigrateExpiryDigest();
    ctx.log("compliance.daily finished", { compliance, emigrate });
  },
};
