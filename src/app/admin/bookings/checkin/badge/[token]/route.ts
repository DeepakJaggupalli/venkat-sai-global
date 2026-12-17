import { bookingCheckinUrl, bookingCodeFromBadge } from "@/modules/bookings/pass";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /admin/bookings/checkin/badge/<signed token> — what the QR on a printed day badge opens. A valid, unexpired
 * token (booking code only, see bookingBadgeUrl) redirects to the staff check-in page of that booking, which itself
 * needs a staff sign-in and the bookings permission. Forged or expired tokens, or the switch off, get a plain 404.
 */
const HEADERS = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" };

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  if (await featureOff("ops.day_badges")) return new Response("Day badges are switched off in Settings, Modules.", { status: 404, headers: HEADERS });
  const code = bookingCodeFromBadge((await params).token);
  if (!code) {
    return new Response("This badge QR code is not valid or has expired. Search the booking code on the Bookings page instead.", {
      status: 404,
      headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return new Response(null, { status: 303, headers: { ...HEADERS, Location: bookingCheckinUrl(code) } });
}
