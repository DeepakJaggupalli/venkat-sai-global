"use client";

import { Check, MinusCircle, RotateCcw } from "lucide-react";
import { useActionState, useId, useState } from "react";
import { toast } from "sonner";

import { ActionButton } from "@/components/admin/action-button";
import { FormErrorAlert, SubmitButton } from "@/components/shared/form";
import { fieldErrorsFor } from "@/components/shared/form/action-result";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionState } from "@/lib/actions";
import { decideItemAction, reviewItemAction } from "@/modules/document-requests/actions";
import { REASON_MAX } from "@/modules/document-requests/rules";

function AskAgainDialog({ itemId, who }: { itemId: string; who: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  // Toast and close when the answer arrives, not in an effect: the refresh it brings renders the item without this
  // dialog, so an effect here would never run.
  const [state, formAction] = useActionState<ActionState, FormData>(async (previous, formData) => {
    const result = await reviewItemAction(previous, formData);
    if (result.ok) {
      toast.success(result.message ?? "Saved.");
      setOpen(false);
    }
    return result;
  }, null);
  const error = fieldErrorsFor(state, "reason")?.[0];
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={setOpen}
      title="Ask again"
      description={`${who}: the file is deleted and the person sees your reason on their page. Say what to fix, in plain words.`}
      trigger={
        <Button size="sm" variant="outline" data-testid="drq-ask_again">
          <RotateCcw aria-hidden="true" />
          Ask again<span className="sr-only">: {who}</span>
        </Button>
      }
    >
      <form action={formAction} noValidate className="space-y-4">
        <FormErrorAlert state={state} fieldLabels={{ reason: "Reason" }} />
        <input type="hidden" name="itemId" value={itemId} />
        <input type="hidden" name="decision" value="ask_again" />
        <div className="space-y-1.5" data-field-name="reason">
          <Label htmlFor={`${id}-reason`}>Reason the person sees</Label>
          <Textarea
            id={`${id}-reason`}
            name="reason"
            rows={3}
            maxLength={REASON_MAX}
            required
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : `${id}-hint`}
            placeholder="The photo is blurred. Please take it again in good light."
          />
          {error ? (
            <p id={`${id}-error`} className="text-sm text-destructive">
              {error}
            </p>
          ) : (
            <p id={`${id}-hint`} className="text-sm text-muted-foreground">
              No internal remarks: the person reads this as you write it.
            </p>
          )}
        </div>
        <SubmitButton pendingLabel="Saving…" data-testid="drq-ask-again-submit">
          Ask again
        </SubmitButton>
      </form>
    </ResponsiveDialog>
  );
}

/**
 * Review buttons of one item on the request page. The server checks the permission, the status and the scan again.
 * Accept and Not needed are ActionButtons, which toast the answer themselves: the refresh renders the item without them.
 */
export function ReviewActions({ itemId, who, canAccept, canAskAgain, canDrop }: { itemId: string; who: string; canAccept: boolean; canAskAgain: boolean; canDrop: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {canAccept ? (
        <ActionButton action={decideItemAction.bind(null, { itemId, decision: "accept" })} variant="default" icon={<Check aria-hidden="true" />} testId="drq-accept">
          Accept<span className="sr-only">: {who}</span>
        </ActionButton>
      ) : null}
      {canAskAgain ? <AskAgainDialog itemId={itemId} who={who} /> : null}
      {canDrop ? (
        <ActionButton action={decideItemAction.bind(null, { itemId, decision: "not_needed" })} icon={<MinusCircle aria-hidden="true" />} testId="drq-not_needed">
          Not needed<span className="sr-only">: {who}</span>
        </ActionButton>
      ) : null}
    </div>
  );
}
