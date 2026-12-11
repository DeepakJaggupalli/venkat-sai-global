import { Ticket } from "lucide-react";
import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { SectionCard } from "@/components/shared/section-card";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";
import { issueFromBookingButtonAction } from "@/modules/walkin-queue/actions";
import { openQueuesOn, tokenForBooking } from "@/modules/walkin-queue/queries";
import { QUEUE_ADMIN_PATH, QUEUE_PERMISSION, TOKEN_STATUS_LABELS } from "@/modules/walkin-queue/schemas";

/**
 * Token card on the booking check-in page (/admin/bookings/checkin/<code>), shown for today's bookings: the person's
 * token number, or Give a token for each open queue of the date (scan the pass, give the token: one step). Renders
 * nothing while ops.walkin_queue is off or without recruitment.assessments.
 */
export async function CheckinTokenCard({ bookingId, date }: { bookingId: string; date: string }) {
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, QUEUE_PERMISSION) || !(await featureOn("ops.walkin_queue"))) return null;
  const token = await tokenForBooking(ctx, bookingId);
  const queues = token ? [] : await openQueuesOn(ctx, date);
  return (
    <SectionCard title="Token" icon={<Ticket />} headingLevel="h2">
      <div data-testid="checkin-token-card">
        {token ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-foreground">
              Token <span className="font-heading text-3xl font-bold tabular-nums" data-testid="checkin-token-number">{token.number}</span>
              <span className="ml-2 text-sm text-muted-foreground">
                {TOKEN_STATUS_LABELS[token.status]} · {token.venue}
              </span>
            </p>
            <Link href={`${QUEUE_ADMIN_PATH}/${token.dayId}`} className="inline-flex min-h-11 items-center font-medium text-navy underline underline-offset-4">
              Open the queue
            </Link>
          </div>
        ) : queues.length ? (
          <div className="flex flex-wrap gap-2">
            {queues.map((q) => (
              <ActionButton key={q.id} action={issueFromBookingButtonAction.bind(null, { dayId: q.id, bookingId })} variant="default" size="default" icon={<Ticket aria-hidden="true" />} testId="checkin-give-token">
                {queues.length > 1 ? `Give a token (${q.venue})` : "Give a token"}
              </ActionButton>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No token queue is open today.{" "}
            <Link href={`${QUEUE_ADMIN_PATH}/new`} className="font-medium text-navy underline underline-offset-4">
              Start a queue
            </Link>
          </p>
        )}
      </div>
    </SectionCard>
  );
}
