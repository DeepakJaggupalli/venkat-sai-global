import "server-only";

import { and, eq, ne } from "drizzle-orm";

import { db } from "@/db";
import { bookingSlots, slotBookings } from "@/db/schema";
import { absoluteUrl } from "@/lib/env";
import { signToken, verifyToken } from "@/lib/signed-token";

import { venueDateTimeToUtc } from "./rules";

/**
 * Entry pass for a booking (trade test, training seat, interview day): a signed link to /book/pass/<token> showing
 * the booking and a QR code. Staff scan the QR with the phone camera; it opens the Command Centre check-in page for
 * that booking code. The token is signed, so passes cannot be found by guessing booking codes.
 */

const PURPOSE = "booking-pass";
const TTL_SECONDS = 180 * 24 * 3600;

export function bookingPassUrl(bookingCode: string): { url: string; expiresAt: Date } {
  const { token, expiresAt } = signToken(PURPOSE, bookingCode, TTL_SECONDS);
  return { url: absoluteUrl(`/book/pass/${token}`), expiresAt };
}

/** The booking code inside a valid pass token, or null. */
export function bookingCodeFromPass(token: string): string | null {
  return verifyToken(token, PURPOSE)?.subject ?? null;
}

/** What the QR on the pass opens: the staff check-in page for this booking. */
export function bookingCheckinUrl(bookingCode: string): string {
  return absoluteUrl(`/admin/bookings/checkin/${encodeURIComponent(bookingCode)}`);
}

// ---------------------------------------------------------------------------
// Day badges: the QR on a printed badge (ops.day_badges)
// ---------------------------------------------------------------------------

const BADGE_PURPOSE = "booking-badge";
/** A badge's QR keeps working until two days after the slot's date (venue clock), then the link stops. */
const BADGE_DAYS_AFTER_SLOT = 2;
/** Never shorter than an hour (a badge printed for a date that has passed still opens for a moment). */
const BADGE_MIN_TTL_SECONDS = 3600;

/**
 * What the QR on a day badge opens: /admin/bookings/checkin/badge/<signed token>, which redirects staff to the
 * check-in page of the booking. The token holds the booking code only (no name, phone or photo) and expires two days
 * after the slot's date (YYYY-MM-DD at the venue).
 */
export function bookingBadgeUrl(bookingCode: string, slotDate: string, now: Date = new Date()): string {
  const endsAt = venueDateTimeToUtc(slotDate, "23:59").getTime() + BADGE_DAYS_AFTER_SLOT * 24 * 3600 * 1000;
  const ttl = Math.max(BADGE_MIN_TTL_SECONDS, Math.ceil((endsAt - now.getTime()) / 1000));
  const { token } = signToken(BADGE_PURPOSE, bookingCode, ttl);
  return absoluteUrl(`/admin/bookings/checkin/badge/${token}`);
}

/** The booking code inside a valid, unexpired badge token, or null. */
export function bookingCodeFromBadge(token: string): string | null {
  return verifyToken(token, BADGE_PURPOSE)?.subject ?? null;
}

/**
 * The slot code of a booking, for the entry pass's "Add to calendar" link (bookingCalendarPath). Null when the
 * booking or its slot is unknown or cancelled.
 */
export async function bookingSlotCode(bookingCode: string): Promise<string | null> {
  const [row] = await db
    .select({ code: bookingSlots.code })
    .from(slotBookings)
    .innerJoin(bookingSlots, eq(bookingSlots.id, slotBookings.slotId))
    .where(and(eq(slotBookings.code, bookingCode), ne(slotBookings.status, "cancelled"), ne(bookingSlots.status, "cancelled")))
    .limit(1);
  return row?.code ?? null;
}
