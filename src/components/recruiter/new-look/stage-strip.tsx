import { BadgeCheck, Check, CircleMinus, CircleX, FileCheck, Inbox, MessagesSquare, Plane, Undo2, type LucideIcon } from "lucide-react";

import { DateText } from "@/components/shared/date-text";
import { cn } from "@/lib/utils";
import { stageStrip, trackerStageLabel, type TrackerStage } from "@/modules/partner-portal/stages";

/** One icon per stage (the text always names it too). */
export const STAGE_ICONS: Record<TrackerStage, LucideIcon> = {
  submitted: Inbox,
  not_accepted: CircleX,
  withdrawn: Undo2,
  applied: FileCheck,
  interviewed: MessagesSquare,
  not_selected: CircleMinus,
  selected: BadgeCheck,
  departed: Plane,
};

/**
 * Where one submitted candidate stands: "Now: Interviewed" in words, then the ordered steps with the current one
 * marked (aria-current="step"). Done steps carry a tick and the words "done"; colour is never the only signal.
 */
export function StageStrip({
  stage,
  interviewed = false,
  stageAt,
  timeZone,
  candidateName,
  className,
}: {
  stage: TrackerStage;
  interviewed?: boolean;
  stageAt?: Date | null;
  timeZone?: string;
  /** Names the list for screen readers ("Stages of Ravi Kumar"). */
  candidateName?: string;
  className?: string;
}) {
  const steps = stageStrip(stage, interviewed);
  const Icon = STAGE_ICONS[stage];
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <p className="flex flex-wrap items-center gap-x-1.5 text-sm font-medium text-foreground">
        <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span>Now: {trackerStageLabel(stage)}</span>
        {stageAt ? (
          <span className="font-normal text-muted-foreground">
            · since <DateText value={stageAt} timeZone={timeZone} />
          </span>
        ) : null}
      </p>
      <ol aria-label={candidateName ? `Stages of ${candidateName}` : "Stages"} className="flex flex-wrap items-center gap-1">
        {steps.map((step) => (
          <li
            key={step.key}
            aria-current={step.state === "current" ? "step" : undefined}
            className={cn(
              "inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[0.6875rem] font-medium whitespace-nowrap",
              step.state === "done" && "border-border bg-surface-subtle text-foreground",
              step.state === "current" && !step.ended && "border-foreground bg-foreground text-background",
              step.state === "current" && step.ended && "border-foreground bg-background text-foreground",
              step.state === "upcoming" && "border-dashed border-border text-muted-foreground",
            )}
          >
            {step.state === "done" ? <Check aria-hidden="true" className="size-3 shrink-0" /> : null}
            {step.label}
            <span className="sr-only">{step.state === "done" ? " (done)" : step.state === "current" ? " (now)" : " (not yet)"}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
