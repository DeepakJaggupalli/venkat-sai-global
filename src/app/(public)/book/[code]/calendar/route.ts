import type { NextRequest } from "next/server";

import { CONTACT } from "@/config/contact";
import { absoluteUrl } from "@/lib/env";
import { logger } from "@/lib/logger";
import { calendarEventWords, calendarLocale } from "@/modules/bookings/calendar-i18n";
import { getPublicSlot } from "@/modules/bookings/queries";
import { buildIcs } from "@/modules/bookings/rules";
import { BOOKING_CODE_PATTERN, BOOKING_KIND_LABELS, SLOT_CODE_PATTERN, type PublicSlotView } from "@/modules/bookings/schemas";
import { PREP_GUIDE_PATH } from "@/modules/prep-guide/content";
import { enabledFeatures, featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /book/<slot code>/calendar[?ref=VSG-BKG-000123][&lang=hi] — "Add to calendar" file (.ics) for a slot: public
 * slot details only (title, date, time, place, what to bring); the optional booking code is echoed into the
 * description. With site.booking_calendar on, the words follow `?lang=` (en/hi/te, anything else English) and the file
 * links to the interview guide (or the slot's page); off, it is the original English file. Times are always UTC.
 */

/** The original English description (site.booking_calendar off). */
function englishDescription(slot: PublicSlotView, ref: string | null): string {
  return [
    `${BOOKING_KIND_LABELS[slot.kind]}: ${slot.trade}`,
    ref ? `Booking code: ${ref}` : null,
    slot.instructions ? `What to bring: ${slot.instructions}` : null,
    slot.feeNote ? `Fees: ${slot.feeNote}` : null,
    `Questions: WhatsApp or call +91 ${CONTACT.whatsapp.display}`,
    CONTACT.businessName,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }): Promise<Response> {
  if (await featureOff("site.bookings")) return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  const code = (await params).code.trim().toUpperCase();
  if (!SLOT_CODE_PATTERN.test(code)) return new Response("Not found.", { status: 404 });
  const refParam = request.nextUrl.searchParams.get("ref")?.trim().toUpperCase() ?? "";
  const ref = BOOKING_CODE_PATTERN.test(refParam) ? refParam : null;
  try {
    const slot = await getPublicSlot(code);
    if (!slot || slot.state === "cancelled") return new Response("Not found.", { status: 404 });
    const on = await enabledFeatures();
    const translated = on.has("site.booking_calendar");
    const locale = calendarLocale(request.nextUrl.searchParams.get("lang"), translated);
    let words = { title: `${slot.title} (Venkat Sai)`, description: englishDescription(slot, ref) };
    let url: string | null = null;
    if (translated) {
      const prepareUrl = on.has("site.prep_guide") && slot.kind !== "training" ? absoluteUrl(locale === "en" ? PREP_GUIDE_PATH : `${PREP_GUIDE_PATH}?lang=${locale}`) : null;
      const detailsUrl = absoluteUrl(`/book/${encodeURIComponent(slot.code)}`);
      words = calendarEventWords({ slot, bookingCode: ref, locale, prepareUrl, detailsUrl });
      url = prepareUrl ?? detailsUrl;
    }
    const ics = buildIcs({
      uid: `${slot.code}${ref ? `-${ref}` : ""}@venkatsai`,
      title: words.title,
      description: words.description,
      location: slot.venue,
      date: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      stamp: new Date(),
      url,
    });
    return new Response(ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="venkat-sai-${slot.code.toLowerCase()}.ics"`,
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (error) {
    logger.error("Calendar file failed", { error });
    return new Response("The calendar file could not be made. Please try again.", { status: 500 });
  }
}
