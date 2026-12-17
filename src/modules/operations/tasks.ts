import "server-only";

import { recurringTaskSwitchedOff } from "@/server/tasks/feature-check";
import type { TaskHandlers } from "@/server/tasks/types";

import { runDocumentExpiryAlerts } from "./document-expiry";
import { runSlaWatch } from "./support";
import { runTaskCleanup, runTaskMorningSummary } from "./task-summary";
import { runOperationsReminders } from "./work";

/**
 * Background task handlers owned by the operations module (registered in src/server/tasks/registry.ts).
 *
 *  support.sla_watch     recurring (hourly, src/server/tasks/schedule.ts): flag SLA breaches, escalate
 *                        grievances, notify assignees / the support team / grievance officers
 *  operations.reminders  recurring (every 30 minutes): task-due reminders (lead time: staff_tasks.remind_minutes_before)
 *                        and lead follow-up reminders
 *  staff_tasks.morning_summary  recurring (hourly): one counts-only summary per staff member a day, in their own zone at
 *                        the hour set in Settings (needs ops.staff_tasks and ops.staff_tasks_summary; task-summary.ts)
 *  staff_tasks.cleanup   recurring (daily): delete finished and cancelled tasks, and their notes, after
 *                        staff_tasks.keep_done_days (always runs: retention)
 *  documents.expiry_alerts  recurring (daily): passports within 6 months and documents within 30 days → one staff
 *                        digest + candidate reminders, once per item and threshold (document-expiry.ts)
 *
 * All are idempotent: breach stamps are set once, every notification carries a dedupe key, and the cleanup only
 * deletes what is past the keep period.
 */
export const tasks: TaskHandlers = {
  "support.sla_watch": async (_payload, ctx) => {
    const summary = await runSlaWatch(new Date());
    ctx.log("Support SLA watch finished", summary);
  },
  "operations.reminders": async (_payload, ctx) => {
    if (await recurringTaskSwitchedOff("operations.reminders", ctx)) return;
    const summary = await runOperationsReminders(new Date());
    ctx.log("Operations reminders sent", summary);
  },
  "staff_tasks.morning_summary": async (_payload, ctx) => {
    if (await recurringTaskSwitchedOff("staff_tasks.morning_summary", ctx)) return;
    const summary = await runTaskMorningSummary(new Date());
    ctx.log("Staff task morning summary finished", summary);
  },
  "staff_tasks.cleanup": async (_payload, ctx) => {
    const summary = await runTaskCleanup(new Date());
    ctx.log("Staff task cleanup finished", summary);
  },
  "documents.expiry_alerts": async (_payload, ctx) => {
    if (await recurringTaskSwitchedOff("documents.expiry_alerts", ctx)) return;
    const summary = await runDocumentExpiryAlerts(new Date());
    ctx.log("Document expiry alerts finished", summary);
  },
};
