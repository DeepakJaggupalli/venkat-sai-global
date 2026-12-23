"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";

import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { SearchableSelect } from "@/components/shared/selects";
import type { SelectOption } from "@/components/shared/types";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveQuoteAction } from "@/modules/quotes/actions";
import { QUOTE_LIMITS, quoteAdminPath } from "@/modules/quotes/rules";

import { QuoteLinesEditor, type QuoteLineDraft } from "./quote-lines-editor";

export type QuoteFormDefaults = {
  title: string;
  currency: string | null;
  validUntil: string;
  paymentTermsDays: number | null;
  advancePercent: number | null;
  replacementDays: number | null;
  recipientName: string | null;
  recipientEmail: string | null;
  terms: string | null;
  taxNote: string | null;
  internalNote: string | null;
  lines: QuoteLineDraft[];
};

type Props = {
  /** Editing a draft. */
  quoteId?: string;
  /** A new quote for this requirement. */
  requirementId?: string;
  defaults: QuoteFormDefaults;
  currencies: SelectOption[];
};

/**
 * Write or edit a draft quote: title, one currency, validity, payment terms, advance, replacement period, who it is
 * addressed to, the lines and the terms. The employer never sees a draft; sending it is a separate step.
 */
export function QuoteForm({ quoteId, requirementId, defaults, currencies }: Props) {
  const router = useRouter();
  const [state, formAction] = useActionState(saveQuoteAction, null);
  const [currency, setCurrency] = useState<string | null>(defaults.currency);
  const [lines, setLines] = useState<QuoteLineDraft[]>(defaults.lines);
  useActionToast(state, {
    onSuccess: (result) => {
      if (!quoteId && result.data?.id) router.push(quoteAdminPath(result.data.id));
      else router.refresh();
    },
  });

  return (
    <form action={formAction} onResetCapture={keepFormValues} className="space-y-6" data-testid="quote-form">
      {quoteId ? <input type="hidden" name="id" value={quoteId} /> : null}
      {requirementId ? <input type="hidden" name="requirementId" value={requirementId} /> : null}
      <FormErrorAlert state={state} />

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Title" name="title" required state={state} className="sm:col-span-2" hint="The employer reads it, for example: Recruitment of 20 welders for Doha.">
          <Input defaultValue={defaults.title} maxLength={QUOTE_LIMITS.title} />
        </FormField>
        <FormField label="Currency" name="currency" required state={state} hint="One currency for the whole quote.">
          {(field) => <SearchableSelect {...field} name="currency" options={currencies} value={currency ?? ""} onValueChange={(v) => setCurrency(v || null)} placeholder="Choose the currency" />}
        </FormField>
        <FormField label="Valid until" name="validUntil" required state={state} hint="The last day the employer can accept.">
          <Input type="date" defaultValue={defaults.validUntil} />
        </FormField>
        <FormField label="Payment within (days of the invoice)" name="paymentTermsDays" optional state={state}>
          <Input type="number" min={0} max={365} inputMode="numeric" defaultValue={defaults.paymentTermsDays ?? undefined} />
        </FormField>
        <FormField label="Advance on acceptance (%)" name="advancePercent" optional state={state} hint="Leave empty for no advance. The advance invoice uses this share of each line.">
          <Input type="number" min={0.01} max={100} step="0.01" inputMode="decimal" defaultValue={defaults.advancePercent ?? undefined} />
        </FormField>
        <FormField label="Free replacement (days after joining)" name="replacementDays" optional state={state}>
          <Input type="number" min={1} max={730} inputMode="numeric" defaultValue={defaults.replacementDays ?? undefined} />
        </FormField>
        <FormField label="Addressed to" name="recipientName" optional state={state}>
          <Input defaultValue={defaults.recipientName ?? undefined} maxLength={QUOTE_LIMITS.name} autoComplete="off" />
        </FormField>
        <FormField label="Employer's email" name="recipientEmail" optional state={state} hint="Needed to send the quote: the acceptance code goes to this address.">
          <Input type="email" defaultValue={defaults.recipientEmail ?? undefined} autoComplete="off" />
        </FormField>
      </div>

      <QuoteLinesEditor lines={lines} onChange={setLines} currency={currency} state={state} />

      <div className="grid gap-4">
        <FormField label="Terms" name="terms" optional state={state} hint="Plain words. Never promise a visa, a job or a result.">
          <Textarea rows={6} defaultValue={defaults.terms ?? undefined} maxLength={QUOTE_LIMITS.terms} />
        </FormField>
        <FormField label="Tax wording" name="taxNote" optional state={state} hint='For example "GST extra as applicable at invoice". Never type a rate you have not checked: invoices use the tax rates set in Revenue and billing.'>
          <Input defaultValue={defaults.taxNote ?? undefined} maxLength={QUOTE_LIMITS.taxNote} />
        </FormField>
        <FormField label="Internal note" name="internalNote" optional state={state} hint="Staff only. Never shown to the employer.">
          <Textarea rows={2} defaultValue={defaults.internalNote ?? undefined} maxLength={QUOTE_LIMITS.internalNote} />
        </FormField>
      </div>

      <SubmitButton pendingLabel="Saving…">{quoteId ? "Save draft" : "Save as draft"}</SubmitButton>
    </form>
  );
}
