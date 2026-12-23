import { CheckCircle2, UserCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionButton } from "@/components/admin/action-button";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { CheckinTokenCard } from "@/components/admin/walkin-queue/checkin-token-card";
import { requireStaff } from "@/modules/identity/authz";
import { checkInBookingAction, setBookingOutcomeAction } from "@/modules/bookings/actions";
import { getBookingForCheckin } from "@/modules/bookings/queries";
import { formatSlotDate, formatTimeRange, venueNow } from "@/modules/bookings/rules";
import { BOOKING_KIND_LABELS, BOOKING_OUTCOME_LABELS, BOOKING_OUTCOME_TONE, BOOKING_OUTCOME_VALUES, BOOKING_STATUS_LABELS, BOOKING_STATUS_TONE, BOOKINGS_ADMIN_PATH, BOOKINGS_PERMISSION } from "@/modules/bookings/schemas";
import { enabledFeatures } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Check in" };

/**
 * /admin/bookings/checkin/<booking code>: opened by scanning a person's entry pass (ops.qr_checkin) or day badge
 * (ops.day_badges). One big "Check in" button, and for interview days the result buttons too. Page not found while
 * both QR codes are switched off.
 */
export default async function CheckinPage({ params }: { params: Promise<{ code: string }> }) {
  const ctx = await requireStaff(BOOKINGS_PERMISSION);
  const on = await enabledFeatures();
  if (!on.has("ops.qr_checkin") && !on.has("ops.day_badges")) notFound();
  const view = await getBookingForCheckin(ctx, decodeURIComponent((await params).code));
  if (!view) notFound();
  const { booking, slot } = view;
  const today = venueNow().date;
  const cancelled = booking.status === "cancelled" || slot.status === "cancelled";

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <PageHeader
        title={booking.name}
        eyebrow={`Check in · ${booking.code}`}
        backLink={{ href: `${BOOKINGS_ADMIN_PATH}/${slot.id}`, label: slot.title }}
        status={
          <StatusBadge tone={BOOKING_STATUS_TONE[booking.status]}>
            {BOOKING_STATUS_LABELS[booking.status]}
          </StatusBadge>
        }
      />
      <SectionCard title={`${BOOKING_KIND_LABELS[slot.kind]}: ${slot.title}`} description={`${formatSlotDate(slot.date)}, ${formatTimeRange(slot.startTime, slot.endTime)} · ${slot.venue}`}>
        <p className="text-base">
          {booking.trade}
          {booking.organizationName ? ` · ${booking.organizationName}` : ""}
          {booking.seats > 1 ? ` · ${booking.seats} seats` : ""}
        </p>
        {slot.date !== today ? (
          <p className="mt-3 rounded-xl border border-warning/40 bg-warning-soft p-3 text-sm text-warning-strong" data-testid="checkin-other-day">
            This booking is for {formatSlotDate(slot.date)}, not today.
          </p>
        ) : null}
        <div className="mt-5">
          {cancelled ? (
            <p className="rounded-xl bg-danger-soft p-4 font-semibold text-danger-strong">This booking was cancelled. Do not check in.</p>
          ) : booking.status === "attended" ? (
            <p className="flex items-center gap-2 rounded-xl bg-success-soft p-4 text-lg font-semibold text-success-strong" data-testid="checked-in">
              <CheckCircle2 aria-hidden="true" className="size-6" />
              Checked in
              {booking.statusChangedAt ? ` at ${new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }).format(booking.statusChangedAt)}` : ""}
            </p>
          ) : (
            <ActionButton action={checkInBookingAction.bind(null, { id: booking.id })} variant="default" size="default" icon={<UserCheck aria-hidden="true" />} testId="check-in">
              Check in
            </ActionButton>
          )}
        </div>
      </SectionCard>

      {!cancelled && slot.date === today ? <CheckinTokenCard bookingId={booking.id} date={slot.date} /> : null}
      {slot.kind === "interview" && !cancelled ? (
        <SectionCard title="Interview result" description="Selected people can get a selection letter from the day's page.">
          <div className="flex flex-wrap items-center gap-2" data-testid="checkin-outcome">
            {booking.outcome ? <StatusBadge tone={BOOKING_OUTCOME_TONE[booking.outcome]}>{BOOKING_OUTCOME_LABELS[booking.outcome]}</StatusBadge> : <span className="text-sm text-muted-foreground">No result yet.</span>}
            {BOOKING_OUTCOME_VALUES.filter((o) => o !== booking.outcome).map((o) => (
              <ActionButton key={o} action={setBookingOutcomeAction.bind(null, { id: booking.id, outcome: o })} testId={`outcome-${o}`}>
                {BOOKING_OUTCOME_LABELS[o]}
              </ActionButton>
            ))}
          </div>
        </SectionCard>
      ) : null}

      <Link href={`${BOOKINGS_ADMIN_PATH}/${slot.id}`} className="inline-flex min-h-11 items-center font-semibold text-navy underline underline-offset-4">
        Open the list for this date
      </Link>
    </div>
  );
}
