import type { NextRequest } from "next/server";
import { z } from "zod";

import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { logDataAccess } from "@/modules/audit";
import { badgeFilename, badgePhotoCandidateId, buildBadgeCards } from "@/modules/bookings/badges";
import { bookingBadgeUrl } from "@/modules/bookings/pass";
import { getSlotForStaff, listBookingPackLinks, type BookingPackLink } from "@/modules/bookings/queries";
import { BOOKING_KIND_LABELS, BOOKINGS_PERMISSION } from "@/modules/bookings/schemas";
import { getStaffContext, staffCan, type StaffContext } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { enabledFeatures, featureOff } from "@/modules/settings/feature-gate";
import { tokenForBooking } from "@/modules/walkin-queue/queries";
import { QUEUE_PERMISSION } from "@/modules/walkin-queue/schemas";
import { loadBadgePhotos, renderBadgesPdf, type BadgePhoto } from "@/server/pdf/badges";
import { pdfResponse } from "@/server/pdf/pack";

/**
 * GET /admin/bookings/[id]/badges[?booking=<booking id>] — day badges for one booking date: an A4 sheet of 8 cards per
 * page for everyone still booked, or one card on A6 for one booking. Name as booked, photo (People Portal profile
 * under the booking's name, only for staff who may view candidates) or initials, trade, booking code and token number,
 * date, time, place and a QR code with the signed check-in link (booking code only). Bookings permission, the staff
 * 2FA rule, switch ops.day_badges, 30 downloads an hour; every download is logged against the date, and each photo
 * printed against its candidate.
 */
export const maxDuration = 60;

const querySchema = z.object({ booking: z.uuid().optional() });

/** Live token numbers from the token queue (by booking id), when the queue is on and the viewer runs it. */
async function queueTokens(ctx: StaffContext, bookingIds: readonly string[], queueOn: boolean): Promise<Map<string, number>> {
  const tokens = new Map<string, number>();
  if (!queueOn || !staffCan(ctx, QUEUE_PERMISSION)) return tokens;
  const found = await Promise.all(bookingIds.map(async (id) => [id, await tokenForBooking(ctx, id)] as const));
  for (const [id, token] of found) if (token) tokens.set(id, token.number);
  return tokens;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in as staff to print badges.", { status: 401 });
  if (!staffCan(ctx, BOOKINGS_PERMISSION)) return new Response("You do not have permission to print badges.", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  if (await featureOff("ops.day_badges")) return new Response("Day badges are switched off in Settings, Modules.", { status: 404 });
  const limit = await rateLimit(`admin:slot-badges:${ctx.user.id}`, 30, 3600);
  if (!limit.allowed) return new Response("Too many downloads. Try again later.", { status: 429 });
  const query = querySchema.safeParse({ booking: request.nextUrl.searchParams.get("booking") ?? undefined });
  if (!query.success) return new Response("This booking could not be found.", { status: 404 });
  const only = query.data.booking ?? null;
  const { id } = await params;
  try {
    const detail = await getSlotForStaff(ctx, id, { log: false });
    if (!detail) return new Response("This date could not be found.", { status: 404 });
    const { slot } = detail;
    if (slot.status === "cancelled") return new Response("This date was cancelled.", { status: 404 });
    const on = await enabledFeatures();
    const ids = detail.bookings.filter((b) => b.status !== "cancelled" && (!only || b.id === only)).map((b) => b.id);
    const tokens = await queueTokens(ctx, ids, on.has("ops.walkin_queue"));
    const { cards, total } = buildBadgeCards(slot, detail.bookings, { only, tokens });
    if (!cards.length) return new Response(only ? "This booking could not be found or was cancelled." : "Nobody is booked on this date.", { status: 404 });

    // Photos only for staff who may view candidates, and only from a profile under the booking's own name.
    const links: Map<string, BookingPackLink> = staffCan(ctx, "candidates.view") ? await listBookingPackLinks(ctx, slot.id) : new Map();
    const candidateFor = new Map<string, string>();
    for (const booking of detail.bookings) {
      const candidateId = cards.some((c) => c.bookingId === booking.id) ? badgePhotoCandidateId(booking, links.get(booking.id)) : null;
      if (candidateId) candidateFor.set(booking.id, candidateId);
    }
    const photos = await loadBadgePhotos(ctx, [...candidateFor.values()]);
    const photoByBooking = new Map<string, BadgePhoto>();
    for (const [bookingId, candidateId] of candidateFor) {
      const photo = photos.get(candidateId);
      if (photo) photoByBooking.set(bookingId, photo);
    }

    const single = only ? cards[0]! : null;
    const bytes = await renderBadgesPdf({
      title: `${BOOKING_KIND_LABELS[slot.kind]} badges - ${slot.title}`,
      cards,
      photos: new Map([...photoByBooking].map(([bookingId, photo]) => [bookingId, photo.jpeg])),
      qrUrl: (card) => bookingBadgeUrl(card.code, slot.date),
      single: Boolean(single),
    });

    await logDataAccess({
      actorUserId: ctx.user.id,
      subjectType: "booking_slot",
      subjectId: slot.id,
      dataCategory: "day_badges",
      accessType: "download",
      reason: single ? `Day badge PDF (one card, ${single.code})` : "Day badges PDF (everyone booked on a date)",
      metadata: { slotCode: slot.code, bookings: cards.map((c) => c.code), booked: total, photos: photoByBooking.size },
    });
    for (const [bookingId, photo] of photoByBooking) {
      await logDataAccess({
        actorUserId: ctx.user.id,
        subjectType: "candidate",
        subjectId: photo.candidateId,
        subjectUserId: photo.userId,
        dataCategory: "day_badges",
        accessType: "download",
        reason: "Profile photo printed on a day badge",
        metadata: { slotCode: slot.code, bookingCode: cards.find((c) => c.bookingId === bookingId)?.code ?? null, fileId: photo.fileId },
      });
    }
    return pdfResponse(bytes, badgeFilename(slot, single));
  } catch (error) {
    if (error instanceof ActionError) return new Response(error.message, { status: error.code === "forbidden" ? 403 : 400 });
    logger.error("Day badges PDF failed", { error });
    return new Response("The badges could not be created. Please try again.", { status: 500 });
  }
}
