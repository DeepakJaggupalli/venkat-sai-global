import "server-only";

import type { FeatureKey } from "@/config/features";

import { RECURRING_TASKS } from "./schedule";
import type { TaskContext } from "./types";

/**
 * Switch checks for background work (Settings, Modules). The scheduler does not enqueue a task while its switch is
 * off; handlers check again when they run, so a run enqueued just before the switch went off does nothing.
 * Background code reads switches through isFeatureEnabled (feature-gate.ts belongs to page requests).
 */

/** True (and logged, without personal data) when the switch is off and the work should be skipped. */
export async function featureSwitchedOff(feature: FeatureKey, ctx: Pick<TaskContext, "log">, label: string): Promise<boolean> {
  const { isFeatureEnabled } = await import("@/modules/settings");
  if (await isFeatureEnabled(feature)) return false;
  ctx.log(`${label} skipped: switched off in Modules`, { feature });
  return true;
}

/** For the handler of a recurring task: true when the task's own switch (RECURRING_TASKS[].feature) is off. */
export async function recurringTaskSwitchedOff(type: string, ctx: Pick<TaskContext, "log">): Promise<boolean> {
  const feature = RECURRING_TASKS.find((task) => task.type === type)?.feature;
  return feature ? featureSwitchedOff(feature, ctx, type) : false;
}
