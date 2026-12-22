"use client";

import { Combine } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef } from "react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CV_MERGE_NOTES_MAX } from "@/db/schema/cv-merges";
import { mergeCvsAction } from "@/modules/duplicates/actions";

export type MergeChoice = { id: string; code: string; name: string; received: string };

/**
 * "Merge": the staff member picks which CV to keep (radio buttons; the older CV is chosen by default), adds an
 * optional note and confirms. After the merge the kept CV opens.
 */
export function MergeDialog({ a, b, defaultKeptId, undoDays }: { a: MergeChoice; b: MergeChoice; defaultKeptId: string; undoDays: number }) {
  const router = useRouter();
  const id = useId();
  const kept = useRef<string>(defaultKeptId);
  return (
    <ConfirmDialog
      trigger={
        <Button size="sm" data-testid="merge-cvs">
          <Combine aria-hidden="true" />
          Merge
        </Button>
      }
      title="Merge these two CVs?"
      description={`Records linked to the other CV move to the one you keep, and the other CV is hidden from the lists. Blank fields on the kept CV take the other CV's values; its own values, stage and remarks stay. You can undo this for ${undoDays} day${undoDays === 1 ? "" : "s"}.`}
      confirmLabel="Merge"
      pendingLabel="Merging…"
      onConfirm={async (formData: FormData) => {
        formData.set("aId", a.id);
        formData.set("bId", b.id);
        kept.current = String(formData.get("keptId") ?? defaultKeptId);
        return mergeCvsAction(null, formData);
      }}
      onSuccess={() => router.push(`/admin/cv-submissions/${kept.current}`)}
    >
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium text-foreground">Which CV to keep</legend>
        {[a, b].map((cv) => (
          <label key={cv.id} htmlFor={`${id}-${cv.id}`} className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm has-[:checked]:border-ring has-[:checked]:bg-surface-subtle">
            <input id={`${id}-${cv.id}`} type="radio" name="keptId" value={cv.id} defaultChecked={cv.id === defaultKeptId} required className="mt-0.5 size-4 accent-teal" />
            <span className="min-w-0">
              <span className="block font-medium text-foreground">
                Keep {cv.code} · {cv.name}
              </span>
              <span className="block text-xs text-muted-foreground">Received {cv.received}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-notes`}>
          Why they are the same person <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea id={`${id}-notes`} name="notes" rows={2} maxLength={CV_MERGE_NOTES_MAX} />
      </div>
    </ConfirmDialog>
  );
}
