"use client";

import { useRouter } from "next/navigation";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/actions";

export type WithdrawLabels = { withdraw: string; title: string; text: string; confirm: string; cancel: string; pending: string };

/**
 * "I do not need a job now" after a confirmation, every label translated. `action` is the Server Action that closes
 * the worker's open return (it only reduces processing).
 */
export function WithdrawReturnButton({ action, labels }: { action: () => Promise<ActionResult<unknown>>; labels: WithdrawLabels }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" className="min-h-11" data-testid="next-job-withdraw">
          {labels.withdraw}
        </Button>
      }
      title={labels.title}
      description={labels.text}
      confirmLabel={labels.confirm}
      cancelLabel={labels.cancel}
      pendingLabel={labels.pending}
      onConfirm={() => action()}
      onSuccess={() => router.refresh()}
    />
  );
}
