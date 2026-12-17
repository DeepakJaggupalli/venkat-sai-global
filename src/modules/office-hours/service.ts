import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { officeHolidays } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { isUniqueViolation } from "@/modules/commercial/errors";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { setSetting } from "@/modules/settings";

import { getHoliday } from "./queries";
import { WEEKDAYS } from "./rules";
import type { HolidayInput, WeeklyHoursInput } from "./schemas";

/**
 * Office hours (settings.manage): the weekly hours are the `office.weekly_hours` setting (saved only here, never by
 * the generic settings form); closed days and special hours are rows of office_holidays, one per date. Holiday names
 * and notes are public office text, never personal data. Every change is audited.
 */

function assertManage(ctx: StaffContext): void {
  if (!staffCan(ctx, "settings.manage")) throw new ActionError("You do not have permission to change the office hours.", { code: "forbidden" });
}

export async function saveWeeklyHours(ctx: StaffContext, weekly: WeeklyHoursInput): Promise<void> {
  assertManage(ctx);
  await setSetting("office.weekly_hours", weekly, ctx.user.id);
  const openDays = WEEKDAYS.filter((d) => weekly[d]).length;
  await audit({ action: "office_hours.saved", entityType: "platform_setting", entityId: null, metadata: { key: "office.weekly_hours", openDays } });
}

const DAY_TAKEN = "office_holidays_day_uq";

/** Adds a date, or changes one (by id). A second row for the same date is a field error on the date. */
export async function saveHoliday(ctx: StaffContext, input: HolidayInput): Promise<{ id: string }> {
  assertManage(ctx);
  const values = { day: input.day, name: input.name, kind: input.kind, opensAt: input.opensAt, closesAt: input.closesAt, note: input.note };
  try {
    if (input.id) {
      const existing = await getHoliday(input.id);
      if (!existing) throw new ActionError("This date was removed. Reload the page.", { code: "not_found" });
      await db.update(officeHolidays).set({ ...values, updatedByUserId: ctx.user.id, updatedAt: new Date() }).where(eq(officeHolidays.id, input.id));
      await audit({ action: "office_holiday.saved", entityType: "office_holiday", entityId: input.id, metadata: { day: input.day, kind: input.kind, previousDay: existing.day } });
      return { id: input.id };
    }
    const [row] = await db
      .insert(officeHolidays)
      .values({ ...values, createdByUserId: ctx.user.id, updatedByUserId: ctx.user.id })
      .returning({ id: officeHolidays.id });
    await audit({ action: "office_holiday.saved", entityType: "office_holiday", entityId: row!.id, metadata: { day: input.day, kind: input.kind, created: true } });
    return { id: row!.id };
  } catch (error) {
    if (isUniqueViolation(error, DAY_TAKEN)) {
      throw new ActionError("This date is already in the list.", { fieldErrors: { day: ["This date is already in the list. Edit that row instead."] } });
    }
    throw error;
  }
}

export async function deleteHoliday(ctx: StaffContext, id: string): Promise<void> {
  assertManage(ctx);
  const [row] = await db.delete(officeHolidays).where(eq(officeHolidays.id, id)).returning({ day: officeHolidays.day, kind: officeHolidays.kind });
  if (!row) throw new ActionError("This date was already removed.", { code: "not_found" });
  await audit({ action: "office_holiday.deleted", entityType: "office_holiday", entityId: id, metadata: { day: row.day, kind: row.kind } });
}
