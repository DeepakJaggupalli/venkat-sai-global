"use client";

import { Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { undoMergeAction } from "@/modules/duplicates/actions";

/** "Undo" on the merge history: moves the records back and shows the merged CV in the lists again. */
export function UndoMergeButton({ mergeId, mergedCode, keptCode }: { mergeId: string; mergedCode: string; keptCode: string }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" size="sm" aria-label={`Undo the merge of ${mergedCode} into ${keptCode}`} data-testid="undo-merge">
          <Undo2 aria-hidden="true" />
          Undo
        </Button>
      }
      title={`Undo the merge of ${mergedCode}?`}
      description={`The records that moved to ${keptCode} go back to ${mergedCode}, filled-in fields are cleared again (unless someone changed them since) and ${mergedCode} shows in the lists again.`}
      confirmLabel="Undo merge"
      pendingLabel="Undoing…"
      onConfirm={async (formData: FormData) => {
        formData.set("mergeId", mergeId);
        return undoMergeAction(null, formData);
      }}
      onSuccess={() => router.refresh()}
    />
  );
}
