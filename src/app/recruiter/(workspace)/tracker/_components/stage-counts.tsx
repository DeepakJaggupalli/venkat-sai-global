import Link from "next/link";

import { STAGE_ICONS } from "@/components/recruiter/new-look/stage-strip";
import { cn } from "@/lib/utils";
import { TRACKER_STAGE_HINTS, TRACKER_STAGES, trackerStageLabel, type TrackerStage } from "@/modules/partner-portal/stages";

/**
 * Candidates per stage on the tracker: each count opens the tracker filtered to that stage (the chosen one is
 * marked with aria-current and the words "showing"). Icon and text, never colour alone.
 */
export function StageCounts({ counts, active, hrefFor }: { counts: Record<TrackerStage, number>; active: TrackerStage | undefined; hrefFor: (stage: TrackerStage | undefined) => string }) {
  return (
    <ul aria-label="Candidates per stage" className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
      {TRACKER_STAGES.map((stage) => {
        const Icon = STAGE_ICONS[stage];
        const current = active === stage;
        return (
          <li key={stage} className="min-w-0">
            <Link
              href={hrefFor(current ? undefined : stage)}
              aria-current={current ? "true" : undefined}
              title={TRACKER_STAGE_HINTS[stage]}
              className={cn(
                "flex h-full min-h-11 flex-col gap-1.5 rounded-xl border p-3 transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none",
                current ? "border-foreground" : "border-border",
              )}
            >
              <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                {trackerStageLabel(stage)}
              </span>
              <span className="font-heading text-2xl leading-none font-bold text-foreground tabular-nums">{counts[stage]}</span>
              {current ? <span className="text-xs font-medium text-foreground">Showing · tap to clear</span> : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
