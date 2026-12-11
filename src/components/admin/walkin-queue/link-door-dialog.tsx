"use client";

import { CalendarPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";

import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { SimpleSelect } from "@/components/shared/selects";
import type { SelectOption } from "@/components/shared/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { linkDoorTokenAction } from "@/modules/walkin-queue/actions";

/**
 * A door walk-in becomes a booking (first name and mobile from the token, the slot and trade chosen here). The mobile
 * number moves to the booking server-side, so it is not shown here.
 */
export function LinkDoorDialog({ dayId, tokenId, number, slotOptions, defaultTrade }: { dayId: string; tokenId: string; number: number; slotOptions: SelectOption[]; defaultTrade: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(linkDoorTokenAction, null);
  useActionToast(state, {
    onSuccess: () => {
      setOpen(false);
      router.refresh();
    },
  });
  if (!slotOptions.length) return null;
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={setOpen}
      title={`Make a booking for token ${number}`}
      description="The booking gets the first name and mobile number the person typed at the door."
      trigger={
        <Button type="button" variant="outline" size="sm" data-testid="link-door-token">
          <CalendarPlus aria-hidden="true" />
          Make booking
          <span className="sr-only"> for token {number}</span>
        </Button>
      }
    >
      <form action={formAction} onResetCapture={keepFormValues} noValidate className="space-y-4">
        <FormErrorAlert state={state} />
        <input type="hidden" name="dayId" value={dayId} />
        <input type="hidden" name="tokenId" value={tokenId} />
        <FormField label="Came for" name="slotId" required state={state}>
          {(field) => <SimpleSelect {...field} options={slotOptions} defaultValue={slotOptions.length === 1 ? slotOptions[0]!.value : undefined} placeholder="Choose the test or interview" />}
        </FormField>
        <FormField label="Trade" name="trade" required state={state}>
          <Input defaultValue={defaultTrade} maxLength={80} className="h-12 text-base" />
        </FormField>
        <SubmitButton pendingLabel="Booking…" className="min-h-12">
          Make booking
        </SubmitButton>
      </form>
    </ResponsiveDialog>
  );
}
