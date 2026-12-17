"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/actions";
import type { RemoveLabels } from "@/modules/worker-questions/types";

/** "Remove" on one of the worker's questions, after a confirmation in the worker's language. */
export function RemoveQuestionButton({ action, labels, srContext }: { action: () => Promise<ActionResult<undefined>>; labels: RemoveLabels; srContext: string }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <Button type="button" variant="ghost" size="sm" className="text-danger-strong" data-testid="remove-question">
          <Trash2 aria-hidden="true" />
          {labels.remove}
          <span className="sr-only"> {srContext}</span>
        </Button>
      }
      title={labels.title}
      description={labels.body}
      confirmLabel={labels.confirm}
      cancelLabel={labels.cancel}
      pendingLabel={labels.removing}
      variant="destructive"
      successMessage={labels.removed}
      onConfirm={async () => {
        const result = await action();
        return result.ok ? result : { ...result, error: labels.error };
      }}
      onSuccess={() => router.refresh()}
    />
  );
}
