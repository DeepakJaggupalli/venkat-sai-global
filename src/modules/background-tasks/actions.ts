"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { env } from "@/lib/env";
import { formatDateTime } from "@/lib/format";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { pauseDays, pauseTaskSchema, resumeTaskSchema } from "./schemas";
import { pauseTask, resumeTask } from "./service";

/** Pause and resume scheduled tasks (settings.flags, same as switching modules). "Run now" is the task queue's action. */

const SCHEDULE_PATH = "/admin/system/schedule";

export const pauseTaskAction = createFormAction(pauseTaskSchema, async ({ type, length }) => {
  const ctx = await requireStaff(["system.jobs", "settings.flags"]);
  await assertFeature("system.task_panel");
  const until = await pauseTask(ctx, type, pauseDays(length));
  revalidatePath(SCHEDULE_PATH);
  return ok(undefined, until ? `Paused until ${formatDateTime(until, { timeZone: ctx.user.timezone ?? env().DEFAULT_TIMEZONE })}` : "Paused until someone resumes it");
});

export const resumeTaskAction = createAction(resumeTaskSchema, async ({ type }) => {
  const ctx = await requireStaff(["system.jobs", "settings.flags"]);
  await assertFeature("system.task_panel");
  await resumeTask(ctx, type);
  revalidatePath(SCHEDULE_PATH);
  return ok(undefined, "Resumed. It runs on its schedule again.");
});
