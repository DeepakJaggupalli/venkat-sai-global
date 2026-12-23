"use client";

import { Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { undoImportAction } from "@/modules/imports/actions";

/** "Undo" on the import history and the import page: removes the records nobody has changed since the import. */
export function UndoImportButton({ batchId, fileName, created }: { batchId: string; fileName: string; created: number }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" size="sm" aria-label={`Undo the import of ${fileName}`} data-testid="undo-import">
          <Undo2 aria-hidden="true" />
          Undo
        </Button>
      }
      title={`Undo the import of ${fileName}?`}
      description={`The ${created === 1 ? "record" : `${created.toLocaleString("en-IN")} records`} this import added ${created === 1 ? "is" : "are"} removed, except any that someone has changed, followed up or linked since. Those are kept. This cannot be undone.`}
      confirmLabel="Undo import"
      pendingLabel="Undoing…"
      variant="destructive"
      onConfirm={async (formData: FormData) => {
        formData.set("batchId", batchId);
        return undoImportAction(null, formData);
      }}
      onSuccess={() => router.refresh()}
    />
  );
}
