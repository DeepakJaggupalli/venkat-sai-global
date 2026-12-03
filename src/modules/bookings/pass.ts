import "server-only";

import { absoluteUrl } from "@/lib/env";
import { signToken, verifyToken } from "@/lib/signed-token";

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
