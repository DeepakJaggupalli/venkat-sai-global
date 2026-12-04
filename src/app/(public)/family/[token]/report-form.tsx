"use client";

import { HeartHandshake } from "lucide-react";
import { useActionState } from "react";

import { FormErrorAlert, FormField, SubmitButton } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { Textarea } from "@/components/ui/textarea";

import { reportCannotReachAction } from "./actions";

export type FamilyReportLabels = { message: string; submit: string; sending: string; errorTitle: string };

/**
 * "We cannot reach them": an optional message and one large button. The answer (sent, or "you told us on …" within a
 * day) replaces the form in a polite status region.
 */
export function FamilyReportForm({ token, lang, labels }: { token: string; lang: string; labels: FamilyReportLabels }) {
  const [state, action] = useActionState(reportCannotReachAction, null);
  if (state?.ok) {
    return (
      <p role="status" className="flex items-start gap-3 rounded-2xl border border-success/40 bg-success-soft p-5 text-base font-semibold text-foreground" data-testid={state.data?.already ? "family-report-already" : "family-report-done"}>
        <HeartHandshake aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success-strong" />
        {state.message}
      </p>
    );
  }
  return (
    <form action={action} onResetCapture={keepFormValues} noValidate className="space-y-4" data-testid="family-report-form">
      <FormErrorAlert state={state} title={labels.errorTitle} />
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="lang" value={lang} />
      <FormField label={labels.message} name="message" state={state}>
        <Textarea rows={3} maxLength={1000} className="min-h-24 text-base md:text-base" />
      </FormField>
      <SubmitButton pendingLabel={labels.sending} variant="destructive" className="h-auto min-h-14 w-full rounded-full px-6 text-base font-semibold sm:w-auto" data-testid="family-report-submit">
        {labels.submit}
      </SubmitButton>
    </form>
  );
}
