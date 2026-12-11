"use client";

import { useActionState, useRef } from "react";

import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { keepFormValues, resetFormValues } from "@/components/shared/form/keep-values";
import { SearchableSelect, SimpleSelect } from "@/components/shared/selects";
import type { SelectOption } from "@/components/shared/types";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { issueFromBookingAction, issueWalkinAction } from "@/modules/walkin-queue/actions";

const INPUT = "h-12 text-base";

/** "From a booking" (searchable list of the date's bookings without a token) and "Walk-in at the desk". */
export function GiveTokenForm({ dayId, bookingOptions, slotOptions, defaultTrade }: { dayId: string; bookingOptions: SelectOption[]; slotOptions: SelectOption[]; defaultTrade: string }) {
  return (
    <Tabs defaultValue="booking" className="space-y-4">
      <TabsList>
        <TabsTrigger value="booking" data-testid="give-tab-booking">
          From a booking
        </TabsTrigger>
        <TabsTrigger value="walkin" data-testid="give-tab-walkin">
          Walk-in at the desk
        </TabsTrigger>
      </TabsList>
      <TabsContent value="booking">
        <FromBookingForm dayId={dayId} options={bookingOptions} />
      </TabsContent>
      <TabsContent value="walkin">
        <WalkinForm dayId={dayId} slotOptions={slotOptions} defaultTrade={defaultTrade} />
      </TabsContent>
    </Tabs>
  );
}

function FromBookingForm({ dayId, options }: { dayId: string; options: SelectOption[] }) {
  const [state, formAction] = useActionState(issueFromBookingAction, null);
  useActionToast(state);
  if (!options.length) return <p className="text-sm text-muted-foreground">Everyone booked for this date already has a token, or nobody has booked.</p>;
  return (
    <form action={formAction} noValidate className="space-y-4" data-testid="give-from-booking">
      <FormErrorAlert state={state} />
      <input type="hidden" name="dayId" value={dayId} />
      <FormField label="Booking" name="bookingId" required state={state} hint="Search by name or booking code. The booking is marked Attended.">
        {(field) => <SearchableSelect {...field} key={options.length} options={options} placeholder="Choose a person" searchPlaceholder="Name or code" />}
      </FormField>
      <SubmitButton pendingLabel="Giving…" className="min-h-12">
        Give token
      </SubmitButton>
    </form>
  );
}

function WalkinForm({ dayId, slotOptions, defaultTrade }: { dayId: string; slotOptions: SelectOption[]; defaultTrade: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction] = useActionState(issueWalkinAction, null);
  useActionToast(state, { onSuccess: () => resetFormValues(formRef.current) });
  if (!slotOptions.length) return <p className="text-sm text-muted-foreground">There is no test or interview on this date. Open a booking date first, then add the walk-in.</p>;
  return (
    <form ref={formRef} action={formAction} onResetCapture={keepFormValues} noValidate className="space-y-4" data-testid="give-walkin">
      <FormErrorAlert state={state} />
      <input type="hidden" name="dayId" value={dayId} />
      <p className="text-sm text-muted-foreground">A booking is made for the person (as Add a booking does), then the token.</p>
      <FormField label="Came for" name="slotId" required state={state}>
        {(field) => <SimpleSelect {...field} options={slotOptions} defaultValue={slotOptions.length === 1 ? slotOptions[0]!.value : undefined} placeholder="Choose the test or interview" />}
      </FormField>
      <FormField label="Name" name="name" required state={state}>
        <Input autoComplete="off" maxLength={120} className={INPUT} />
      </FormField>
      <FormField label="Mobile / WhatsApp number" name="phone" required state={state}>
        <Input type="tel" inputMode="tel" autoComplete="off" maxLength={20} placeholder="98765 43210" className={INPUT} />
      </FormField>
      <FormField label="Trade" name="trade" required state={state}>
        <Input defaultValue={defaultTrade} maxLength={80} className={INPUT} />
      </FormField>
      <FormField label="Notes (staff only)" name="notes" optional state={state}>
        <Textarea rows={2} maxLength={1000} className="text-base" />
      </FormField>
      <label className="flex cursor-pointer items-start gap-3 text-sm text-foreground">
        <input type="checkbox" name="consentToContact" value="true" className="mt-0.5 size-5 shrink-0 accent-[var(--brand-navy)]" />
        <span>The person agreed that we may call or WhatsApp them about this booking.</span>
      </label>
      {state && !state.ok && state.fieldErrors?.consentToContact ? <p className="text-sm font-medium text-danger-strong">{state.fieldErrors.consentToContact[0]}</p> : null}
      <SubmitButton pendingLabel="Giving…" className="min-h-12">
        Book and give token
      </SubmitButton>
    </form>
  );
}
