"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/actions";

export type RemoveFamilyContactLabels = { remove: string; title: string; text: string; cancel: string; pending: string };

/**
 * Remove a family contact after a confirmation, with every label translated (the worker pages are in the worker's
 * language). `action` is a bound Server Action (e.g. `removeAction.bind(null, { id })`).
 */
export function RemoveFamilyContactButton({ action, labels, testId }: { action: () => Promise<ActionResult<unknown>>; labels: RemoveFamilyContactLabels; testId?: string }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" size="sm" className="min-h-11 md:min-h-8" data-testid={testId}>
          <Trash2 aria-hidden="true" />
          {labels.remove}
        </Button>
      }
      title={labels.title}
      description={labels.text}
      confirmLabel={labels.remove}
      cancelLabel={labels.cancel}
      pendingLabel={labels.pending}
      variant="destructive"
      onConfirm={() => action()}
      onSuccess={() => router.refresh()}
    />
  );
}
