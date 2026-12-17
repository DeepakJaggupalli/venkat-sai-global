"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ActionError, createAction, createFormAction, ok } from "@/lib/actions";
import { rateLimit } from "@/lib/rate-limit";
import { f } from "@/lib/validation";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { staffPushDeviceSchema, staffPushEndpointSchema, staffPushSubscribeSchema } from "./schemas";
import {
  phoneAlertDeviceId,
  removeStaffPushSubscription,
  saveStaffPushChoices,
  saveStaffPushSubscription,
  sendStaffTestAlert,
} from "./staff-alerts";

/**
 * Phone alerts (/admin/phone-alerts): any active staff member, for their own phones only (every query is scoped to the
 * signed-in user). Switch notifications.staff_push.
 */

const PAGE_PATH = "/admin/phone-alerts";

async function staff() {
  const ctx = await requireStaff();
  await assertFeature("notifications.staff_push");
  return ctx;
}

/** Is this browser one of my alert phones? (the page asks once it knows the browser's subscription). */
export const phoneAlertsStatusAction = createAction(staffPushEndpointSchema, async ({ endpoint }) => {
  const ctx = await staff();
  return ok({ deviceId: await phoneAlertDeviceId(ctx, endpoint) });
});

export const turnOnPhoneAlertsAction = createAction(staffPushSubscribeSchema, async (input) => {
  const ctx = await staff();
  const limit = await rateLimit(`staff-push:on:${ctx.user.id}`, 20, 3600);
  if (!limit.allowed) throw new ActionError("Too many tries. Please wait a few minutes.");
  const { dropped } = await saveStaffPushSubscription(ctx, input);
  revalidatePath(PAGE_PATH);
  return ok(
    { dropped },
    dropped ? "Alerts are on for this phone. Your oldest phone no longer gets alerts (phone limit reached)." : "Alerts are on for this phone.",
  );
});

export const turnOffPhoneAlertsAction = createAction(staffPushEndpointSchema, async ({ endpoint }) => {
  const ctx = await staff();
  await removeStaffPushSubscription(ctx, { endpoint });
  revalidatePath(PAGE_PATH);
  return ok(undefined, "Alerts are off for this phone.");
});

export const removePhoneAlertsDeviceAction = createAction(staffPushDeviceSchema, async ({ id }) => {
  const ctx = await staff();
  const removed = await removeStaffPushSubscription(ctx, { id });
  if (!removed) throw new ActionError("This phone was already removed.");
  revalidatePath(PAGE_PATH);
  return ok(undefined, "That phone no longer gets alerts.");
});

export const savePhoneAlertEventsAction = createFormAction(z.object({ events: f.stringArray() }), async ({ events }) => {
  const ctx = await staff();
  const picked = await saveStaffPushChoices(ctx, events);
  revalidatePath(PAGE_PATH);
  return ok(undefined, picked.length ? "Your alert choices are saved." : "Saved: no events picked, so your phones get no alerts.");
});

export const sendTestPhoneAlertAction = createAction(staffPushEndpointSchema, async ({ endpoint }) => {
  const ctx = await staff();
  const limit = await rateLimit(`staff-push:test:${ctx.user.id}`, 5, 600);
  if (!limit.allowed) throw new ActionError("Too many test alerts. Please wait a few minutes.");
  const outcome = await sendStaffTestAlert(ctx, endpoint);
  if (outcome === "not_found") throw new ActionError("Turn on alerts on this phone first.");
  if (outcome === "gone") {
    revalidatePath(PAGE_PATH);
    throw new ActionError("This phone stopped accepting alerts. Turn alerts on again.");
  }
  if (outcome === "failed") throw new ActionError("The test alert could not be sent. Try again in a minute.");
  return ok(undefined, "Test alert sent. It should appear on this phone in a few seconds.");
});
