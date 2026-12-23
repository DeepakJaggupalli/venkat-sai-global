"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { bookingIdSchema, detailsFormSchema, joinResultSchema, JOIN_RESULT_LABELS, ONLINE_ADMIN_PATH, ONLINE_FEATURES, ONLINE_PERMISSION, slotAdminPath, slotIdSchema, timesFormSchema } from "./schemas";
import { fillOnlineTimes, markWorkerReminded, saveOnlineDetails, saveOnlineTimes, setJoinResult } from "./service";

/** recruitment.assessments and the switches, checked here; the services check the permission again. */
async function staff(...extra: Parameters<typeof assertFeature>) {
  const ctx = await requireStaff(ONLINE_PERMISSION);
  await assertFeature(...ONLINE_FEATURES, ...extra);
  return ctx;
}

/** The interview day page (its card) and the list. Slot ids come from the services. */
function revalidate(slotId: string): void {
  revalidatePath(slotAdminPath(slotId));
  revalidatePath(ONLINE_ADMIN_PATH);
}

export const saveOnlineDetailsAction = createFormAction(detailsFormSchema, async (input) => {
  const { created, changed } = await saveOnlineDetails(await staff(), input);
  revalidate(input.slotId);
  return ok(undefined, created ? "Online interview set up. Now give each person a time." : changed ? "Call details saved." : "No change.");
});

export const saveOnlineTimesAction = createFormAction(timesFormSchema, async (input) => {
  const { slotId, set, cleared } = await saveOnlineTimes(await staff(), input);
  revalidate(slotId);
  return ok(undefined, set || cleared ? "Times saved." : "No change.");
});

export const fillOnlineTimesAction = createAction(slotIdSchema, async ({ slotId }) => {
  const { filled, left } = await fillOnlineTimes(await staff(), slotId);
  revalidate(slotId);
  const leftText = left ? ` ${left === 1 ? "1 person does" : `${left} people do`} not fit before the end of the day: give them a time by hand.` : "";
  return ok(undefined, filled ? `${filled === 1 ? "1 time" : `${filled} times`} filled in.${leftText}` : `Everyone already has a time.${leftText}`);
});

export const setJoinResultAction = createAction(joinResultSchema, async (input) => {
  const { slotId, attendance } = await setJoinResult(await staff(), input);
  revalidate(slotId);
  const extra = attendance ? (input.result === "joined" ? " Marked as attended." : " Marked as did not come.") : "";
  return ok(undefined, `Call result: ${JOIN_RESULT_LABELS[input.result]}.${extra}`);
});

export const markWorkerRemindedAction = createAction(bookingIdSchema, async ({ bookingId }) => {
  const { slotId } = await markWorkerReminded(await staff("ops.online_interview_whatsapp"), bookingId);
  revalidate(slotId);
  return ok(undefined, "Marked as reminded.");
});
