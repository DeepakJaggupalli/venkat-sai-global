import { CalendarCheck, CircleSlash, ListChecks, Ticket } from "lucide-react";
import Link from "next/link";

import { TravelStepBadges } from "@/components/admin/travel-steps/step-badges";
import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatSlotDate } from "@/modules/bookings/rules";
import { BOOKING_OUTCOME_LABELS, BOOKING_OUTCOME_TONE, BOOKING_STATUS_LABELS } from "@/modules/bookings/schemas";
import type { PipelineCard } from "@/modules/requirement-pipeline/queries";
import { PIPELINE_SOURCE_LABELS, PIPELINE_STAGE_LABELS } from "@/modules/requirement-pipeline/stages";

import { PipelineMoveDialog } from "./pipeline-move-dialog";

/**
 * One person on the requirement pipeline board: name (link to the record), CV or application code, trade, the
 * date they reached this column and the badges that explain it (shortlist, interview day, ticket, tracker step,
 * not going ahead). No contact details. The move button shows only when the page allows it.
 */
export function PipelineCardItem({ card, requirementId, canMove, timeZone }: { card: PipelineCard; requirementId: string; canMove: boolean; timeZone: string }) {
  const kindLabel = card.kind === "booking" ? "Interview day booking" : PIPELINE_SOURCE_LABELS[card.kind];
  return (
    <li className="space-y-2 rounded-lg border border-border bg-card p-3 text-sm shadow-xs" data-testid="pipeline-card">
      <div className="min-w-0">
        <Link href={card.href} className="font-medium break-words text-teal-strong underline underline-offset-4">
          {card.kind === "booking" ? `Booked: ${card.name}` : card.name}
        </Link>
        <p className="text-xs break-words text-muted-foreground">
          {[card.code, card.trade, kindLabel].filter(Boolean).join(" · ")}
        </p>
        {card.since ? (
          <p className="text-xs text-muted-foreground">
            {`${PIPELINE_STAGE_LABELS[card.stage]} since `}
            <DateText value={card.since} timeZone={timeZone} dateOnly={typeof card.since === "string"} />
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {card.closed ? (
          <StatusBadge tone="neutral" size="sm" dot={false} icon={<CircleSlash aria-hidden="true" className="size-3" />} srPrefix="Not going ahead:">
            {card.closed}
          </StatusBadge>
        ) : null}
        {card.onShortlist ? (
          <StatusBadge tone="info" size="sm" dot={false} icon={<ListChecks aria-hidden="true" className="size-3" />}>
            On a shortlist
          </StatusBadge>
        ) : null}
        {card.booking ? (
          <StatusBadge tone={card.booking.outcome ? BOOKING_OUTCOME_TONE[card.booking.outcome] : "neutral"} size="sm" dot={false} icon={<CalendarCheck aria-hidden="true" className="size-3" />}>
            {`Interview ${formatSlotDate(card.booking.date, "short")}: ${card.booking.outcome ? BOOKING_OUTCOME_LABELS[card.booking.outcome] : BOOKING_STATUS_LABELS[card.booking.status]}`}
          </StatusBadge>
        ) : null}
        {card.ticket ? (
          <StatusBadge tone="brand" size="sm" dot={false} icon={<Ticket aria-hidden="true" className="size-3" />}>
            Ticket
          </StatusBadge>
        ) : null}
        {card.travel ? <TravelStepBadges step={card.travel.step} block={card.travel.block} stuck={card.travel.stuck} daysOnStep={card.travel.daysOnStep} /> : null}
      </div>

      {card.links.length || card.recordResultHref ? (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {card.recordResultHref ? (
            <li>
              <Link href={card.recordResultHref} className="font-medium text-teal-strong underline underline-offset-4">
                Record result
              </Link>
            </li>
          ) : null}
          {card.links.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="text-teal-strong underline underline-offset-4">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {canMove && card.move ? <PipelineMoveDialog requirementId={requirementId} move={card.move} name={card.name} /> : null}
    </li>
  );
}
