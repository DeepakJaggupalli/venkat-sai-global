import "server-only";

import { eq } from "drizzle-orm";

import { SETTINGS, type BackgroundTaskPausesSetting } from "@/config/settings";
import { db } from "@/db";
import { platformSettings } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import type { StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";

import { activePauses, isDeletionTask, isPausableTask } from "./pauses";

/**
 * Pause and resume scheduled tasks (settings.flags, system.task_panel). The only writer of `background_tasks.paused`:
 * each change locks the setting row, drops ended pauses and writes the rest back, so two staff members pausing at the
 * same moment never lose each other's pause.
 */

const KEY = "background_tasks.paused";
const DAY_MS = 24 * 3600_000;

async function updatePauses(ctx: StaffContext, change: (current: BackgroundTaskPausesSetting, now: Date, maxDays: number) => BackgroundTaskPausesSetting, auditEntry: { action: string; type: string; metadata: Record<string, unknown> }): Promise<void> {
  const maxDays = await getSetting("background_tasks.max_pause_days");
  await db.transaction(async (tx) => {
    await tx.insert(platformSettings).values({ key: KEY, value: {}, description: SETTINGS[KEY].label, updatedByUserId: ctx.user.id }).onConflictDoNothing();
    const [row] = await tx.select({ value: platformSettings.value }).from(platformSettings).where(eq(platformSettings.key, KEY)).for("update").limit(1);
    const now = new Date();
    const kept: BackgroundTaskPausesSetting = {};
    for (const [type, p] of activePauses(row?.value as BackgroundTaskPausesSetting | undefined, now, maxDays)) {
      kept[type] = { until: p.until ? p.until.toISOString() : null, byUserId: p.byUserId, at: p.at.toISOString() };
    }
    await tx.update(platformSettings).set({ value: change(kept, now, maxDays), updatedByUserId: ctx.user.id, updatedAt: now }).where(eq(platformSettings.key, KEY));
    await audit({ action: auditEntry.action, entityType: "background_task", entityId: auditEntry.type, metadata: auditEntry.metadata, tx });
  });
}

/**
 * Pause a task without a switch of its own for `days` days, or until resumed (`null`). Tasks that delete old personal
 * data need a number of days, at most background_tasks.max_pause_days. Returns when the pause ends (null = until resumed).
 */
export async function pauseTask(ctx: StaffContext, type: string, days: number | null): Promise<Date | null> {
  if (!isPausableTask(type)) throw new ActionError("This task cannot be paused here. Tasks with a switch are turned off in Settings, Modules.");
  const maxDays = await getSetting("background_tasks.max_pause_days");
  if (isDeletionTask(type)) {
    if (days === null) throw new ActionError("This task deletes old personal data, so it can only be paused for a number of days.");
    if (days > maxDays) throw new ActionError(`This task deletes old personal data, so it can be paused for at most ${maxDays} day${maxDays === 1 ? "" : "s"}.`);
  }
  let until: Date | null = null;
  await updatePauses(
    ctx,
    (current, now) => {
      until = days === null ? null : new Date(now.getTime() + days * DAY_MS);
      return { ...current, [type]: { until: until ? until.toISOString() : null, byUserId: ctx.user.id, at: now.toISOString() } };
    },
    { action: "system.task_paused", type, metadata: { type, days, deletesData: isDeletionTask(type) } },
  );
  return until;
}

/** Resume a paused task: it runs again at the scheduler's next tick when this interval has not run yet. */
export async function resumeTask(ctx: StaffContext, type: string): Promise<void> {
  if (!isPausableTask(type)) throw new ActionError("Unknown scheduled task.");
  await updatePauses(
    ctx,
    (current) => {
      if (!current[type]) throw new ActionError("This task is not paused.");
      const rest = { ...current };
      delete rest[type];
      return rest;
    },
    { action: "system.task_resumed", type, metadata: { type } },
  );
}
