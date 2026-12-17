import "server-only";

import type { BackgroundTaskPausesSetting } from "@/config/settings";
import { logger } from "@/lib/logger";
import { RECURRING_TASKS } from "@/server/tasks/schedule";

/**
 * Pauses of scheduled tasks (system.task_panel). Stored in the setting `background_tasks.paused`, written only by
 * service.ts. Only tasks without a switch of their own can be paused (a task with a switch is turned off in Modules).
 * Tasks that delete old personal data (DPDP data minimisation) never stay paused longer than
 * `background_tasks.max_pause_days`, counted from when they were paused, even if the stored end is later.
 * While system.task_panel is off no pause applies: every task runs on its schedule as before.
 */

/** Recurring tasks that delete old personal data or records (see their descriptions in schedule.ts). */
const DELETION_TASK_TYPES: ReadonlySet<string> = new Set([
  "identity.cleanup",
  "analytics.retention",
  "staff_check.purge_reports",
  "offer_check.purge",
  "whatsapp_batches.daily",
  "document_requests.daily",
  "family_contacts.cleanup",
  "returning_workers.daily",
  "worker_stories.daily",
  "callbacks.daily",
  "salary_checks.daily",
  "walkin_queue.daily",
  "interview_scores.daily",
  "staff_tasks.cleanup",
  "social.cleanup",
  "system.cleanup",
  "background_tasks.cleanup",
]);

const DAY_MS = 24 * 3600_000;

export function isDeletionTask(type: string): boolean {
  return DELETION_TASK_TYPES.has(type);
}

/** A task that can be paused here: a known recurring task without a switch of its own. */
export function isPausableTask(type: string): boolean {
  const def = RECURRING_TASKS.find((t) => t.type === type);
  return Boolean(def && !def.feature);
}

export type TaskPause = { until: Date | null; byUserId: string; at: Date };

function validDate(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Pauses in force at `now`: unknown or switch-owned task types and ended pauses are dropped; deletion tasks end at most
 * `maxPauseDays` after they were paused.
 */
export function activePauses(stored: BackgroundTaskPausesSetting | null | undefined, now: Date, maxPauseDays: number): Map<string, TaskPause> {
  const out = new Map<string, TaskPause>();
  if (!stored || typeof stored !== "object") return out;
  for (const [type, entry] of Object.entries(stored)) {
    if (!isPausableTask(type) || !entry || typeof entry !== "object") continue;
    const at = validDate(entry.at);
    if (!at) continue;
    let until = entry.until === null ? null : validDate(entry.until);
    if (entry.until !== null && !until) continue;
    if (isDeletionTask(type)) {
      const cap = new Date(at.getTime() + Math.max(1, maxPauseDays) * DAY_MS);
      until = until && until < cap ? until : cap;
    }
    if (until && until <= now) continue;
    out.set(type, { until, byUserId: typeof entry.byUserId === "string" ? entry.byUserId : "", at });
  }
  return out;
}

/** The pauses in force now; empty while system.task_panel is off. */
export async function loadPauses(now: Date = new Date()): Promise<Map<string, TaskPause>> {
  const { getSettings, isFeatureEnabled } = await import("@/modules/settings");
  if (!(await isFeatureEnabled("system.task_panel"))) return new Map();
  const s = await getSettings(["background_tasks.paused", "background_tasks.max_pause_days"]);
  return activePauses(s["background_tasks.paused"], now, s["background_tasks.max_pause_days"]);
}

let memo: { at: number; types: Promise<Set<string>> } | null = null;

/**
 * Task types the scheduler skips at `now` (read once per scheduler run: the same `now` reuses the result). Never throws:
 * when the pauses cannot be read, nothing counts as paused and the schedule runs as before.
 */
export function pausedTaskTypes(now: Date): Promise<Set<string>> {
  if (memo?.at !== now.getTime()) {
    memo = {
      at: now.getTime(),
      types: loadPauses(now)
        .then((pauses) => new Set(pauses.keys()))
        .catch((error: unknown) => {
          logger.error("Could not read scheduled task pauses", { error });
          return new Set<string>();
        }),
    };
  }
  return memo.types;
}
