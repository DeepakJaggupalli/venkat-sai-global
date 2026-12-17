import { ArrowRight } from "lucide-react";

import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import { Button } from "@/components/ui/button";
import { movePipelineCardAction } from "@/modules/requirement-pipeline/actions";
import type { PipelineMove } from "@/modules/requirement-pipeline/queries";
import { MOVE_NOTE_MAX, PIPELINE_STAGE_LABELS } from "@/modules/requirement-pipeline/stages";

/** What each move does, in the words of the existing action it calls. */
function moveDescription(move: PipelineMove): string {
  if (move.kind === "cv") {
    const stage = move.status === "departed" ? "Departed" : PIPELINE_STAGE_LABELS[move.to];
    return `The CV stage changes to ${stage}, as on the CV page: the stage history, the audit trail and the employer checks apply.`;
  }
  return `The application moves to its ${PIPELINE_STAGE_LABELS[move.to]} stage through the application pipeline: its rules, history and the worker's update apply.`;
}

/**
 * The move button of one card: a confirm dialog (keyboard-operable, Radix) with an optional note to the worker, then
 * the board's move action (toast and refresh through ActionForm).
 */
export function PipelineMoveDialog({ requirementId, move, name }: { requirementId: string; move: PipelineMove; name: string }) {
  const label = `Move to ${PIPELINE_STAGE_LABELS[move.to]}`;
  return (
    <ActionDialog
      title={`${label}: ${name}`}
      description={moveDescription(move)}
      trigger={
        <Button size="sm" variant="outline" className="w-full" aria-label={`${label}: ${name}`}>
          <ArrowRight aria-hidden="true" />
          {label}
        </Button>
      }
    >
      <ActionForm
        action={movePipelineCardAction}
        hidden={{ requirementId, kind: move.kind, id: move.id, to: move.to }}
        fields={[
          {
            name: "note",
            label: "Note to the worker",
            kind: "textarea",
            optional: true,
            rows: 3,
            hint:
              move.kind === "cv"
                ? `Shown to the worker when they check their CV status (replaces the current note; leave blank to keep it). At most ${MOVE_NOTE_MAX} characters. No internal remarks.`
                : `Shown to the worker with this application update. At most ${MOVE_NOTE_MAX} characters. No internal remarks.`,
          },
        ]}
        submitLabel={label}
        pendingLabel="Moving…"
      />
    </ActionDialog>
  );
}
