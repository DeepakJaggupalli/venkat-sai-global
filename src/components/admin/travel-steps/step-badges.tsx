import { AlertTriangle, Ban } from "lucide-react";

import { StatusBadge } from "@/components/shared/status-badge";
import type { TravelTrackStep } from "@/db/schema/travel-steps";
import { stepTone, TRAVEL_BLOCK_LABELS, TRAVEL_STEP_LABELS, type TravelBlock } from "@/modules/travel-steps/rules";

/** The current step, and the Blocked / Stuck warnings next to it (words, never colour alone). */
export function TravelStepBadges({ step, block, stuck, daysOnStep }: { step: TravelTrackStep; block: TravelBlock | null; stuck: boolean; daysOnStep: number }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <StatusBadge tone={stepTone(step)} size="sm" srPrefix="Current step:">
        {TRAVEL_STEP_LABELS[step]}
      </StatusBadge>
      {block ? (
        <StatusBadge tone="danger" size="sm" dot={false} icon={<Ban aria-hidden="true" className="size-3" />}>
          {`Blocked: ${TRAVEL_BLOCK_LABELS[block]}`}
        </StatusBadge>
      ) : null}
      {stuck ? (
        <StatusBadge tone="warning" size="sm" dot={false} icon={<AlertTriangle aria-hidden="true" className="size-3" />}>
          {`Stuck ${daysOnStep} days`}
        </StatusBadge>
      ) : null}
    </span>
  );
}
