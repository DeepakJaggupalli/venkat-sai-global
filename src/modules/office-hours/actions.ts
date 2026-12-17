"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { holidayIdSchema, holidaySchema, weeklyHoursSchema } from "./schemas";
import { deleteHoliday, saveHoliday, saveWeeklyHours } from "./service";

/** /admin/settings/office-hours: weekly hours and closed days or special hours (settings.manage, site.office_hours). */

async function manager() {
  await assertFeature("site.office_hours");
  return requireStaff("settings.manage");
}

function refresh(): void {
  revalidatePath("/admin/settings/office-hours");
  revalidatePath("/contact");
}

export const saveWeeklyHoursAction = createFormAction(weeklyHoursSchema, async (weekly) => {
  const ctx = await manager();
  await saveWeeklyHours(ctx, weekly);
  refresh();
  return ok(undefined, "Weekly hours saved.");
});

export const saveHolidayAction = createFormAction(holidaySchema, async (input) => {
  const ctx = await manager();
  const { id } = await saveHoliday(ctx, input);
  refresh();
  return ok({ id }, input.id ? "Date saved." : "Date added.");
});

export const deleteHolidayAction = createAction(holidayIdSchema, async ({ id }) => {
  const ctx = await manager();
  await deleteHoliday(ctx, id);
  refresh();
  return ok(undefined, "Date removed.");
});
