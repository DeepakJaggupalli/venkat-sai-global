"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { requireStaff } from "@/modules/identity/authz";
import { getCurrentUser } from "@/modules/identity/session";

import {
  BOOK_PUBLIC_PATH,
  BOOKINGS_ADMIN_PATH,
  BOOKINGS_PERMISSION,
  bookingOutcomeSchema,
  bookingRequestSchema,
  bookingSlotSchema,
  bookingStatusSchema,
  slotCancelSchema,
  staffBookingSchema,
  type BookingResult,
} from "./schemas";
import { bookingPassUrl } from "./pass";
import { bookSlot, cancelSlot, createSlot, createStaffBooking, setBookingOutcome, setBookingStatus, setSlotOpen, updateSlot } from "./service";
import { createSelectionLetter } from "@/modules/documents/service";
import { assertFeature, featureOn } from "@/modules/settings/feature-gate";
import { recordCampaignResultFromCookies } from "@/modules/qr-campaigns/service";
import { setDefaultBranch } from "@/modules/branches/service";

/** Public: book seats on a slot (/book/<code>). Consent, honeypot and rate limits are enforced by the service. */
export const bookSlotAction = createFormAction<typeof bookingRequestSchema, BookingResult>(bookingRequestSchema, async (input) => {
  await assertFeature("site.bookings");
  const [meta, user] = await Promise.all([getRequestMeta(), getCurrentUser().catch(() => null)]);
  const result = await bookSlot(input, { ipHash: meta.ipHash, userId: user?.id ?? null });
  if (!result.existing) await recordCampaignResultFromCookies("booking", result.code);
  revalidatePath(BOOK_PUBLIC_PATH);
  revalidatePath(`${BOOK_PUBLIC_PATH}/${input.slotCode}`);
  // Entry pass (QR) for the day, only with a booking code (never for a number booked under another name).
  const passOn = await featureOn("ops.qr_checkin");
  const withPass: BookingResult = { ...result, passUrl: result.code && passOn ? bookingPassUrl(result.code).url : null };
  return ok(withPass, result.existing ? "You already have a booking for this date." : "Your seat is booked.");
});

function revalidateSlot(id: string): void {
  revalidatePath(BOOKINGS_ADMIN_PATH);
  revalidatePath(`${BOOKINGS_ADMIN_PATH}/${id}`);
  revalidatePath(BOOK_PUBLIC_PATH);
}

/** Create a slot (then open its page) or save changes to one. */
export const saveSlotAction = createFormAction(bookingSlotSchema, async (input) => {
  const ctx = await requireStaff(BOOKINGS_PERMISSION);
  if (input.id) {
    const result = await updateSlot(ctx, { ...input, id: input.id });
    revalidateSlot(result.id);
    redirect(`${BOOKINGS_ADMIN_PATH}/${result.id}${result.scheduleChanged && result.activeBookings > 0 ? "?changed=1" : ""}`);
  }
  const created = await createSlot(ctx, input);
  await setDefaultBranch("booking_slot", created.id, ctx);
  revalidateSlot(created.id);
  redirect(`${BOOKINGS_ADMIN_PATH}/${created.id}?created=1`);
});

/** Close a slot to new bookings, or open it again. */
export const setSlotOpenAction = createAction(z.object({ id: z.uuid(), open: z.boolean() }), async (input) => {
  const ctx = await requireStaff(BOOKINGS_PERMISSION);
  await setSlotOpen(ctx, input);
  revalidateSlot(input.id);
  return ok(undefined, input.open ? "Open for booking again." : "Closed. No new bookings.");
});

/** Cancel a slot with a reason (its bookings are cancelled; the page lists the people to tell). */
export const cancelSlotAction = createFormAction(slotCancelSchema, async (input) => {
  const ctx = await requireStaff(BOOKINGS_PERMISSION);
  const { toInform } = await cancelSlot(ctx, input);
  revalidateSlot(input.id);
  return ok({ toInform }, toInform ? `Slot cancelled. Tell the ${toInform === 1 ? "person" : `${toInform} people`} who booked.` : "Slot cancelled.");
});

/** Attended / did not come / cancelled / booked again. */
export const setBookingStatusAction = createAction(bookingStatusSchema, async (input) => {
  const ctx = await requireStaff(BOOKINGS_PERMISSION);
  const { slotId, changed } = await setBookingStatus(ctx, input);
  revalidateSlot(slotId);
  return ok(undefined, changed ? "Booking updated." : "No change.");
});

/** Staff add a booking for someone who phoned or walked in. */
export const addStaffBookingAction = createFormAction(staffBookingSchema, async (input) => {
  const ctx = await requireStaff(BOOKINGS_PERMISSION);
  const booking = await createStaffBooking(ctx, input);
  revalidateSlot(booking.slotId);
  return ok({ code: booking.code }, `Booked: ${booking.code}.`);
});

/** Interview days: record Selected / Waiting list / Not selected (or clear it). */
export const setBookingOutcomeAction = createAction(bookingOutcomeSchema, async (input) => {
  const ctx = await requireStaff(BOOKINGS_PERMISSION);
  const { slotId } = await setBookingOutcome(ctx, input);
  revalidateSlot(slotId);
  return ok(undefined, input.outcome ? "Result saved." : "Result cleared.");
});

/** Check-in from a scanned entry pass: marks the person as having come. */
export const checkInBookingAction = createAction(z.object({ id: z.uuid() }), async ({ id }) => {
  const ctx = await requireStaff(BOOKINGS_PERMISSION);
  const { slotId, changed } = await setBookingStatus(ctx, { id, status: "attended" });
  revalidateSlot(slotId);
  revalidatePath(`${BOOKINGS_ADMIN_PATH}/checkin`, "layout");
  return ok(undefined, changed ? "Checked in." : "Already checked in.");
});

/** The entry pass link for one booking, to send on WhatsApp (valid for about six months). */
export const bookingPassLinkAction = createAction(z.object({ code: z.string().trim().min(3).max(40) }), async ({ code }) => {
  await requireStaff(BOOKINGS_PERMISSION);
  const { url, expiresAt } = bookingPassUrl(code.toUpperCase());
  return ok({ url, expiresAt: expiresAt.toISOString() });
});

/** Selection letter for a person marked Selected (waits for approval in Certificates and letters). */
export const makeSelectionLetterAction = createAction(z.object({ id: z.uuid(), slotId: z.uuid() }), async ({ id, slotId }) => {
  const ctx = await requireStaff("training.certificates");
  const { created } = await createSelectionLetter(ctx, id);
  revalidateSlot(slotId);
  revalidatePath("/admin/documents", "layout");
  return ok(undefined, created ? "Selection letter made. Approve it in Certificates and letters, then send it." : "This person already has a selection letter.");
});
