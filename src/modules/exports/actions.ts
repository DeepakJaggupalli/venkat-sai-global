"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { EXPORT_SCHEDULES_PATH, exportSchedulePath } from "./centre";
import { exportScheduleIdSchema, exportScheduleSchema, exportScheduleToggleSchema } from "./schedule-schemas";
import { deleteExportSchedule, saveExportSchedule, setExportScheduleEnabled } from "./schedules";

/** Weekly exports. The list's own permission (and settings.manage for someone else's schedule) is checked by the service. */

export const saveExportScheduleAction = createFormAction(exportScheduleSchema, async (input) => {
  const ctx = await requireStaff();
  await assertFeature("admin.export_centre", "exports.schedules");
  const { id, created } = await saveExportSchedule(ctx, input);
  revalidatePath(EXPORT_SCHEDULES_PATH);
  revalidatePath(exportSchedulePath(id));
  return ok({ id }, created ? "Weekly export created" : "Saved");
});

export const toggleExportScheduleAction = createAction(exportScheduleToggleSchema, async ({ id, enabled }) => {
  const ctx = await requireStaff();
  await setExportScheduleEnabled(ctx, id, enabled);
  revalidatePath(EXPORT_SCHEDULES_PATH);
  revalidatePath(exportSchedulePath(id));
  return ok(undefined, enabled ? "Weekly export switched on" : "Weekly export paused");
});

export const deleteExportScheduleAction = createAction(exportScheduleIdSchema, async ({ id }) => {
  const ctx = await requireStaff();
  await deleteExportSchedule(ctx, id);
  revalidatePath(EXPORT_SCHEDULES_PATH);
  redirect(EXPORT_SCHEDULES_PATH);
});
