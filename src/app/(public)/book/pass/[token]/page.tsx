import { CalendarDays, CalendarPlus, MapPin } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { toDataURL } from "qrcode";

import { PageHero } from "@/components/public/page-hero";
import { CONTACT_BUTTON_STYLES } from "@/components/public/requirements/contact-buttons";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { PrepGuideLink } from "@/components/public/prep-guide/prep-guide-link";
import { OnlineInterviewPassNote } from "@/components/public/online-interviews/pass-note";
import { getLocale } from "@/i18n/server";
import { cn } from "@/lib/utils";
import { calendarLinkLabels } from "@/modules/bookings/calendar-i18n";
import { bookingCheckinUrl, bookingCodeFromPass, bookingSlotCode } from "@/modules/bookings/pass";
import { getBookingPass } from "@/modules/bookings/queries";
import { bookingCalendarPath, formatSlotDate, formatTimeRange } from "@/modules/bookings/rules";
import { BOOKING_KIND_LABELS } from "@/modules/bookings/schemas";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Entry pass", robots: { index: false, follow: false } };

/**
 * /book/pass/<signed token>: the entry pass for a trade test, training seat or interview day. The QR code opens the
 * Command Centre check-in page for this booking, so staff scan it with the phone camera at the desk.
 */
export default async function BookingPassPage({ params }: { params: Promise<{ token: string }> }) {
  await requireFeature("site.bookings", "ops.qr_checkin");
  const code = bookingCodeFromPass((await params).token);
  if (!code) notFound();
  const pass = await getBookingPass(code);
  if (!pass) notFound();
  const qr = await toDataURL(bookingCheckinUrl(pass.code), { margin: 1, width: 560, errorCorrectionLevel: "M" });
  // "Add to calendar" in the saved language (site.booking_calendar): the date, venue time, place and the guide link.
  const slotCode = (await featureOn("site.booking_calendar")) ? await bookingSlotCode(pass.code) : null;
  const locale = await getLocale();
  const calendar = slotCode ? { href: bookingCalendarPath(slotCode, pass.code, locale), ...calendarLinkLabels(locale) } : null;

  return (
    <>
      <PageHero eyebrow={BOOKING_KIND_LABELS[pass.slot.kind]} title="Your entry pass" intro={`Hello ${pass.firstName}. Show this page at the desk when you come. Our staff scan the QR code to check you in.`} />
      <div className="container-page max-w-3xl py-10 sm:py-14">
        <section className="grid gap-6 rounded-3xl border border-border bg-white p-6 shadow-card sm:grid-cols-[minmax(0,1fr)_16rem] sm:p-8" data-testid="booking-pass">
          <div className="space-y-4">
            <div>
              <p className="text-sm text-muted-foreground">Booking code</p>
              <p className="font-mono text-3xl font-bold tracking-wide text-foreground tabular-nums" translate="no" data-testid="pass-code">
                {pass.code}
              </p>
            </div>
            <div>
              <p className="font-heading text-xl font-semibold text-navy">{pass.slot.title}</p>
              <p className="mt-2 flex items-start gap-2 text-foreground/85">
                <CalendarDays aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
                {formatSlotDate(pass.slot.date)}, {formatTimeRange(pass.slot.startTime, pass.slot.endTime)}
              </p>
              <p className="mt-1 flex items-start gap-2 text-foreground/85">
                <MapPin aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
                {pass.slot.venue}
              </p>
              {pass.seats > 1 ? <p className="mt-1 text-foreground/85">{pass.seats} seats</p> : null}
            </div>
            {pass.slot.instructions ? (
              <div className="rounded-2xl bg-surface-subtle p-4 text-sm">
                <p className="font-semibold text-foreground">What to bring</p>
                <p className="mt-1 whitespace-pre-line text-foreground/85">{pass.slot.instructions}</p>
              </div>
            ) : null}
            <PrepGuideLink kind={pass.slot.kind} />
            <OnlineInterviewPassNote bookingCode={pass.code} locale={locale} />
            {calendar ? (
              <div className="print:hidden" lang={locale}>
                <a href={calendar.href} rel="nofollow" className={cn(CONTACT_BUTTON_STYLES.outline, "min-h-12")} aria-describedby="pass-calendar-hint" data-testid="pass-add-to-calendar">
                  <CalendarPlus aria-hidden="true" />
                  {calendar.add}
                </a>
                <p id="pass-calendar-hint" className="mt-1 text-sm text-muted-foreground">
                  {calendar.hint}
                </p>
              </div>
            ) : null}
            <PrintButton label="Print or save this pass" />
          </div>
          <div className="flex flex-col items-center gap-2">
            {/* Data URL from the server: a plain img keeps the pass printable and offline-friendly. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={`QR code to check in booking ${pass.code}`} width={256} height={256} className="size-64 rounded-xl border border-border" />
            <p className="text-center text-xs text-muted-foreground">For our staff: scan to check in</p>
          </div>
        </section>
      </div>
    </>
  );
}
