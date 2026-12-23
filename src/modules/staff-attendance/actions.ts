"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { officeZone } from "@/modules/office-hours/queries";
import { assertFeature } from "@/modules/settings/feature-gate";

import { ATTENDANCE_FEATURE, ATTENDANCE_PATH, CALENDAR_PATH, LEAVE_FEATURE, LEAVE_PATH, TEAM_PERMISSION } from "./labels";
import { clockTime, daysText } from "./rules";
import { attendanceNoteSchema, correctDaySchema, leaveDecisionSchema, leaveIdSchema, leaveRequestSchema } from "./schemas";
import { cancelLeave, checkIn, checkOut, correctDay, decideLeave, requestLeave, saveTodayNote } from "./service";

/**
 * Server Actions of staff attendance and leave: switch → staff (tasks.team for managers' actions) → service (which
 * checks again) → refresh. The Command Centre home shows the check in card, so it is refreshed with the page.
 */

function refreshAttendance(): void {
  revalidatePath(ATTENDANCE_PATH);
  revalidatePath("/admin");
}

function refreshLeave(): void {
  revalidatePath(LEAVE_PATH);
  revalidatePath(ATTENDANCE_PATH);
  revalidatePath(CALENDAR_PATH);
}

export const checkInAction = createAction(z.object({}), async () => {
  await assertFeature(ATTENDANCE_FEATURE);
  const ctx = await requireStaff();
  const { at } = await checkIn(ctx);
  refreshAttendance();
  return ok(undefined, `Checked in at ${clockTime(at, officeZone())}.`);
});

export const checkOutAction = createAction(z.object({}), async () => {
  await assertFeature(ATTENDANCE_FEATURE);
  const ctx = await requireStaff();
  const { at } = await checkOut(ctx);
  refreshAttendance();
  return ok(undefined, `Checked out at ${clockTime(at, officeZone())}.`);
});

export const saveTodayNoteAction = createFormAction(attendanceNoteSchema, async (input) => {
  await assertFeature(ATTENDANCE_FEATURE);
  const ctx = await requireStaff();
  await saveTodayNote(ctx, input);
  refreshAttendance();
  return ok(undefined, input.note ? "Note saved." : "Note cleared.");
});

export const correctDayAction = createFormAction(correctDaySchema, async (input) => {
  await assertFeature(ATTENDANCE_FEATURE);
  const ctx = await requireStaff(TEAM_PERMISSION);
  await correctDay(ctx, input);
  refreshAttendance();
  return ok(undefined, "Day corrected. The reason is kept with the day.");
});

export const requestLeaveAction = createFormAction(leaveRequestSchema, async (input) => {
  await assertFeature(LEAVE_FEATURE);
  const ctx = await requireStaff();
  const { days } = await requestLeave(ctx, input);
  refreshLeave();
  return ok(undefined, `Leave asked for (${daysText(days)}). A manager will approve or decline it.`);
});

export const decideLeaveAction = createFormAction(leaveDecisionSchema, async (input) => {
  await assertFeature(LEAVE_FEATURE);
  const ctx = await requireStaff(TEAM_PERMISSION);
  const { approved } = await decideLeave(ctx, input);
  refreshLeave();
  return ok(undefined, approved ? "Leave approved." : "Leave declined.");
});

export const cancelLeaveAction = createAction(leaveIdSchema, async ({ id }) => {
  await assertFeature(LEAVE_FEATURE);
  const ctx = await requireStaff();
  await cancelLeave(ctx, id);
  refreshLeave();
  return ok(undefined, "Leave request cancelled.");
});
