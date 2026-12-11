import { CalendarDays, FileStack } from "lucide-react";
import Link from "next/link";

import { EmployerWatchBanner } from "@/components/admin/employer-watch/watch-banner";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { CANDIDATE_PACK_PERMISSIONS } from "@/modules/bookings/pack";
import { formatTimeRange } from "@/modules/bookings/rules";
import { BOOKING_KIND_LABELS, BOOKINGS_ADMIN_PATH } from "@/modules/bookings/schemas";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";
import type { DeskSlot } from "@/modules/walkin-queue/queries";

/**
 * The tests and interviews of the queue's date, with their booking pages (attendance, results, letters) and the
 * candidate pack. Interview days show the employer watch warning, as the booking page does.
 */
export async function SlotsCard({ ctx, slots }: { ctx: StaffContext; slots: DeskSlot[] }) {
  const [packOn, doorOn] = await Promise.all([featureOn("ops.interview_packs"), featureOn("ops.walkin_queue_self_service")]);
  const canPack = packOn && staffCan(ctx, CANDIDATE_PACK_PERMISSIONS);
  return (
    <SectionCard title="Tests and interviews on this date" headingLevel="h2" icon={<CalendarDays />}>
      {slots.length ? (
        <ul className="divide-y divide-border" data-testid="queue-slots">
          {slots.map((slot) => (
            <li key={slot.id} className="space-y-2 py-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <Link href={`${BOOKINGS_ADMIN_PATH}/${slot.id}`} className="font-medium text-navy underline-offset-4 hover:underline">
                    {slot.title}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {BOOKING_KIND_LABELS[slot.kind]} · {formatTimeRange(slot.startTime, slot.endTime)} · {slot.trade}
                  </p>
                </div>
                {canPack ? (
                  <a href={`${BOOKINGS_ADMIN_PATH}/${slot.id}/pack`} rel="nofollow" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-navy underline-offset-4 hover:underline">
                    <FileStack aria-hidden="true" className="size-4" />
                    Candidate pack (PDF)
                  </a>
                ) : null}
              </div>
              {slot.kind === "interview" ? <EmployerWatchBanner target={{ employerName: slot.employerName }} /> : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title="No tests or interviews on this date"
          description={
            doorOn
              ? "Tokens can still be given with the door QR. Walk-ins at the desk need a test or interview on this date."
              : "Walk-ins at the desk need a test or interview on this date."
          }
          size="sm"
        />
      )}
    </SectionCard>
  );
}
