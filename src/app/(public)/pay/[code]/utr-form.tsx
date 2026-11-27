"use client";

import { useActionState } from "react";

import { FormErrorAlert, FormField } from "@/components/shared/form";
import { Input } from "@/components/ui/input";

import { submitUtrAction } from "./actions";

/** "I have paid": the UPI transaction ID (UTR) from the payment app. */
export function UtrForm({ code }: { code: string }) {
  const [state, action, pending] = useActionState(submitUtrAction, null);
  if (state?.ok) {
    return (
      <p role="status" className="rounded-2xl bg-success-soft p-4 font-medium text-success-strong" data-testid="utr-sent">
        {state.message}
      </p>
    );
  }
  return (
    <form action={action} className="space-y-3" data-testid="utr-form">
      <FormErrorAlert state={state} />
      <input type="hidden" name="code" value={code} />
      <FormField label="UPI transaction ID (UTR)" name="utr" required state={state} hint="After paying, open the payment in your UPI app and copy the 12-digit transaction / UTR number.">
        <Input inputMode="numeric" autoComplete="off" maxLength={40} className="h-12 text-base" />
      </FormField>
      <button type="submit" disabled={pending} className="inline-flex min-h-12 items-center rounded-full bg-foreground px-6 font-semibold text-white hover:bg-[#26262b] disabled:opacity-70" data-testid="utr-submit">
        {pending ? "Sending…" : "I have paid"}
      </button>
    </form>
  );
}
