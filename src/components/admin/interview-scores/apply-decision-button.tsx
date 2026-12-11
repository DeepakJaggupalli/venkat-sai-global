"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { SlotBookingOutcome } from "@/db/schema/bookings";
import { applyDecisionAction } from "@/modules/interview-scores/actions";
import { DECISION_LABELS } from "@/modules/interview-scores/constants";

type Props = {
  scoreId: string;
  decision: SlotBookingOutcome;
  /** "changed": the employer changed the decision after staff applied the earlier one. */
  changed: boolean;
  /** The CV under the booking's name a Selected decision may move (staff with candidates.view). */
  cv: { code: string } | null;
  /** candidates.manage: needed to move the CV. */
  canMoveCv: boolean;
  label: string;
};

/**
 * Apply the employer's decision to the booking's result with one click (never automatic). For Selected with a linked
 * CV, a ticked-by-default box also moves that CV to Selected (needs candidates.manage). The decision on the button is
 * sent along: if the employer changed it since the page loaded, nothing is applied and the row reloads to show the
 * new one.
 */
export function ApplyDecisionButton({ scoreId, decision, changed, cv, canMoveCv, label }: Props) {
  const router = useRouter();
  const id = useId();
  const [pending, start] = useTransition();
  const offerCv = decision === "selected" && cv !== null;
  const [moveCv, setMoveCv] = useState(offerCv && canMoveCv);

  const apply = () =>
    start(async () => {
      const result = await applyDecisionAction({ scoreId, decision, moveCv: offerCv && canMoveCv && moveCv });
      if (result.ok) {
        toast.success(result.message ?? "Applied.");
        router.refresh();
        return;
      }
      toast.error(result.error);
      if (result.code === "conflict") router.refresh();
    });

  return (
    <div className="flex flex-col items-start gap-1.5" data-testid="apply-decision">
      {offerCv ? (
        <label htmlFor={`${id}-cv`} className="flex items-center gap-2 text-xs text-foreground">
          <input id={`${id}-cv`} type="checkbox" checked={moveCv} disabled={!canMoveCv} onChange={(e) => setMoveCv(e.target.checked)} className="size-4 accent-[var(--brand-teal)]" data-testid="apply-move-cv" />
          Also move CV {cv.code} to Selected
        </label>
      ) : null}
      {offerCv && !canMoveCv ? <p className="text-xs text-muted-foreground">Moving the CV needs the permission to manage candidates.</p> : null}
      <Button type="button" size="sm" variant={changed ? "outline" : "default"} onClick={apply} disabled={pending} data-testid="apply-decision-button">
        {pending ? "Applying…" : `${changed ? "Apply the new decision" : "Apply"}: ${DECISION_LABELS[decision]}`}
        <span className="sr-only"> for {label}</span>
      </Button>
    </div>
  );
}
