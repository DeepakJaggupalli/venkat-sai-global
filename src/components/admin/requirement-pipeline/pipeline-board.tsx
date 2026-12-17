import { EmptyState } from "@/components/shared/empty-state";
import type { PipelineCard } from "@/modules/requirement-pipeline/queries";
import type { PipelineMoveKind } from "@/modules/requirement-pipeline/schemas";
import { PIPELINE_STAGE_HINTS, PIPELINE_STAGE_LABELS, PIPELINE_STAGES, type PipelineStage } from "@/modules/requirement-pipeline/stages";

import { PipelineCardItem } from "./pipeline-card";

/**
 * The six columns of the requirement pipeline board, each a labelled section with a list of cards (or its empty
 * state). The columns scroll sideways inside their own container on narrow screens, never the page.
 * `movable` lists the move kinds this viewer may use (empty while ops.requirement_pipeline_moves is off).
 */
export function PipelineBoard({
  requirementId,
  columns,
  stages = PIPELINE_STAGES,
  movable,
  timeZone,
}: {
  requirementId: string;
  columns: Record<PipelineStage, PipelineCard[]>;
  stages?: readonly PipelineStage[];
  movable: readonly PipelineMoveKind[];
  timeZone: string;
}) {
  return (
    <div className="-mx-1 overflow-x-auto px-1 pb-2" data-testid="requirement-pipeline-board">
      <div className="grid auto-cols-[minmax(15rem,1fr)] grid-flow-col gap-3">
        {stages.map((stage) => {
          const cards = columns[stage];
          const headingId = `pipeline-${stage}-title`;
          return (
            <section key={stage} aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-surface-subtle p-3">
              <h2 id={headingId} className="flex items-center justify-between gap-2 text-sm font-semibold text-foreground">
                {PIPELINE_STAGE_LABELS[stage]}
                <span className="rounded-full bg-card px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                  {cards.length}
                  <span className="sr-only"> people</span>
                </span>
              </h2>
              {cards.length ? (
                <ul className="space-y-2">
                  {cards.map((card) => (
                    <PipelineCardItem key={card.key} card={card} requirementId={requirementId} canMove={card.move !== null && movable.includes(card.move.kind)} timeZone={timeZone} />
                  ))}
                </ul>
              ) : (
                <EmptyState size="sm" title="Nobody here" description={PIPELINE_STAGE_HINTS[stage]} />
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
