import { Pause, Play } from "lucide-react";

import { ActionButton } from "@/components/admin/action-button";
import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import { Callout } from "@/components/shared/callout";
import { Button } from "@/components/ui/button";
import { pauseTaskAction, resumeTaskAction } from "@/modules/background-tasks/actions";
import type { ScheduledTask } from "@/modules/background-tasks/queries";
import { PAUSE_LENGTH_LABELS, PAUSE_LENGTHS } from "@/modules/background-tasks/schemas";

/** Pause (dialog with the length) or Resume for a task without a switch of its own (settings.flags). */
export function PauseControl({ task, maxPauseDays }: { task: ScheduledTask; maxPauseDays: number }) {
  if (task.pause) {
    return (
      <ActionButton action={resumeTaskAction.bind(null, { type: task.type })} icon={<Play aria-hidden className="size-3.5" />} testId={`resume-${task.type}`}>
        Resume<span className="sr-only"> {task.description}</span>
      </ActionButton>
    );
  }
  const options = PAUSE_LENGTHS.filter((l) => !task.deletesData || (l !== "manual" && Number(l) <= maxPauseDays)).map((l) => ({ value: l, label: PAUSE_LENGTH_LABELS[l] }));
  return (
    <ActionDialog
      title="Pause this task"
      description={task.description}
      trigger={
        <Button variant="outline" size="sm" data-testid={`pause-${task.type}`}>
          <Pause aria-hidden className="size-3.5" />
          Pause<span className="sr-only"> {task.description}</span>
        </Button>
      }
    >
      <div className="space-y-4">
        {task.deletesData ? (
          <Callout tone="warning" title="Personal data is kept longer while paused">
            This task deletes old personal data, as the privacy rules require. It resumes by itself after at most {maxPauseDays} day{maxPauseDays === 1 ? "" : "s"}.
          </Callout>
        ) : null}
        <ActionForm
          action={pauseTaskAction}
          hidden={{ type: task.type }}
          fields={[{ name: "length", label: "Pause for", kind: "select", required: true, options, defaultValue: options[0]?.value ?? null, hint: "Run now still works while the task is paused." }]}
          submitLabel="Pause task"
          pendingLabel="Pausing…"
        />
      </div>
    </ActionDialog>
  );
}
