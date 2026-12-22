"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";
import { setDefaultBranch } from "@/modules/branches/service";

import {
  callNextSchema,
  dayIdSchema,
  doorOpenSchema,
  issueFromBookingSchema,
  issueWalkinSchema,
  linkDoorTokenSchema,
  QUEUE_ADMIN_PATH,
  QUEUE_PERMISSION,
  queueDaySchema,
  queueDayUpdateSchema,
  renewLinkSchema,
  tokenActionSchema,
  tokenRefSchema,
  TOKEN_ACTION_LABELS,
  type IssueFromBookingInput,
} from "./schemas";
import { callNext, closeQueueDay, createQueueDay, issueFromBooking, issueWalkin, linkDoorToken, renewLink, revealDoorPhone, setDoorOpen, setTokenStatus, updateQueueDay } from "./service";

/**
 * Token queue desk actions (/admin/queue). Each checks the switch and the staff member (recruitment.assessments),
 * then calls the service, which checks both again and re-reads every id from the database. The door page's action is
 * in src/app/(public)/queue/[token]/actions.ts.
 */

async function guard() {
  await assertFeature("ops.walkin_queue");
  return requireStaff(QUEUE_PERMISSION);
}

function revalidateDay(dayId: string): void {
  revalidatePath(`${QUEUE_ADMIN_PATH}/${dayId}`);
  revalidatePath(QUEUE_ADMIN_PATH);
}

export const saveQueueDayAction = createFormAction(queueDaySchema, async (input) => {
  const ctx = await guard();
  const { id } = await createQueueDay(ctx, input);
  await setDefaultBranch("queue_day", id, ctx);
  revalidatePath(QUEUE_ADMIN_PATH);
  redirect(`${QUEUE_ADMIN_PATH}/${id}`);
});

export const updateQueueDayAction = createFormAction(queueDayUpdateSchema, async (input) => {
  const ctx = await guard();
  await updateQueueDay(ctx, input);
  revalidateDay(input.id);
  return ok(undefined, "Queue saved");
});

async function giveFromBooking(input: IssueFromBookingInput) {
  const ctx = await guard();
  const token = await issueFromBooking(ctx, input);
  revalidateDay(input.dayId);
  revalidatePath("/admin/bookings", "layout");
  return ok({ number: token.number }, token.existing ? `This booking already has token ${token.number}` : `Token ${token.number} given`);
}

/** The desk's "From a booking" form. */
export const issueFromBookingAction = createFormAction(issueFromBookingSchema, giveFromBooking);

/** The check-in page's "Give a token" button. */
export const issueFromBookingButtonAction = createAction(issueFromBookingSchema, giveFromBooking);

export const issueWalkinAction = createFormAction(issueWalkinSchema, async (input) => {
  const ctx = await guard();
  const result = await issueWalkin(ctx, input);
  revalidateDay(input.dayId);
  return ok(result, `Booking ${result.bookingCode} made. Token ${result.number} given`);
});

export const callNextAction = createAction(callNextSchema, async (input) => {
  const ctx = await guard();
  const called = await callNext(ctx, input);
  revalidateDay(input.dayId);
  return ok(called ?? undefined, called ? `Token ${called.number} called to ${input.counter}` : "Nobody is waiting");
});

export const tokenAction = createAction(tokenActionSchema, async (input) => {
  const ctx = await guard();
  const { number } = await setTokenStatus(ctx, input);
  revalidateDay(input.dayId);
  return ok(undefined, `Token ${number}: ${TOKEN_ACTION_LABELS[input.action].toLowerCase()}`);
});

export const linkDoorTokenAction = createFormAction(linkDoorTokenSchema, async (input) => {
  const ctx = await guard();
  const { bookingCode } = await linkDoorToken(ctx, input);
  revalidateDay(input.dayId);
  return ok({ bookingCode }, `Booking ${bookingCode} linked to the token`);
});

export const renewLinkAction = createAction(renewLinkSchema, async (input) => {
  const ctx = await guard();
  await renewLink(ctx, input);
  revalidateDay(input.dayId);
  return ok(undefined, input.link === "display" ? "New screen link made. The old one has stopped." : "New door link made. Print the poster again.");
});

export const setDoorOpenAction = createAction(doorOpenSchema, async (input) => {
  const ctx = await guard();
  await setDoorOpen(ctx, input);
  revalidateDay(input.dayId);
  return ok(undefined, input.open ? "Door QR tokens are on" : "Door QR tokens are off");
});

export const closeQueueDayAction = createAction(dayIdSchema, async (input) => {
  const ctx = await guard();
  await closeQueueDay(ctx, input);
  revalidateDay(input.dayId);
  return ok(undefined, "Queue closed for the day");
});

export const revealDoorPhoneAction = createAction(tokenRefSchema, async (input) => {
  const ctx = await guard();
  const value = await revealDoorPhone(ctx, input);
  return ok({ value });
});
