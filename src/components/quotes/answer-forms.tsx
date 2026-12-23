"use client";

import { useRouter } from "next/navigation";
import { useActionState, useId, useState } from "react";

import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult, ActionState } from "@/lib/actions";
import { acceptQuoteLinkAction, acceptQuotePortalAction, declineQuoteLinkAction, declineQuotePortalAction, sendQuoteCodeAction } from "@/modules/quotes/actions";
import { QUOTE_LIMITS } from "@/modules/quotes/rules";

/**
 * How the employer answers a quote. On the private link: name (and designation), a 6-digit code emailed to the quote's
 * recipient, then Accept; or Decline with a reason. In the Employer Portal: name and the confirmation box (the signed-in
 * member is the proof). After an answer the page refreshes and shows the result.
 */

const AGREE_TEXT = "I accept this quote and its terms on behalf of my company, and I am allowed to do so.";

function AgreeBox({ state }: { state: ActionState<unknown> }) {
  const id = useId();
  const error = state && !state.ok ? state.fieldErrors?.agree?.[0] : undefined;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="flex items-start gap-2 text-sm text-foreground">
        <input id={id} type="checkbox" name="agree" value="on" required className="mt-0.5 size-4 accent-[var(--brand-teal)]" aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} />
        {AGREE_TEXT}
      </label>
      {error ? (
        <p id={`${id}-error`} className="text-sm text-danger-strong">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function useRefreshOnSuccess<T>(state: ActionState<T>, onSuccess?: (result: Extract<ActionResult<T>, { ok: true }>) => void) {
  const router = useRouter();
  useActionToast(state, {
    onSuccess: (result) => {
      onSuccess?.(result);
      router.refresh();
    },
  });
}

/** Decline with a reason (link or portal). */
function DeclineForm({ action, hidden }: { action: (prev: ActionState<{ code: string }>, formData: FormData) => Promise<ActionResult<{ code: string }>>; hidden: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(action, null);
  useRefreshOnSuccess(state);
  if (!open) {
    return (
      <Button type="button" variant="ghost" onClick={() => setOpen(true)} data-testid="quote-decline-open">
        This quote does not suit us
      </Button>
    );
  }
  return (
    <form action={formAction} onResetCapture={keepFormValues} className="space-y-3 rounded-lg border border-border p-4" data-testid="quote-decline-form">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <FormErrorAlert state={state} />
      <FormField label="Tell us why" name="reason" required state={state} hint="For example the fee, the timing or the terms. We read every answer.">
        <Textarea rows={3} maxLength={QUOTE_LIMITS.declineReason} />
      </FormField>
      <div className="flex flex-wrap gap-2">
        <SubmitButton variant="outline" pendingLabel="Sending…">
          Decline the quote
        </SubmitButton>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** The private link: send the code, then type it and accept. */
export function LinkAnswerPanel({ token, sentToMasked, codeSent }: { token: string; sentToMasked: string; codeSent: boolean }) {
  const [step, setStep] = useState<"details" | "code">(codeSent ? "code" : "details");
  const [person, setPerson] = useState({ name: "", designation: "" });
  const [codeState, codeAction] = useActionState(sendQuoteCodeAction, null);
  const [acceptState, acceptAction] = useActionState(acceptQuoteLinkAction, null);
  useActionToast(codeState, { onSuccess: () => setStep("code") });
  useRefreshOnSuccess(acceptState);

  return (
    <section aria-labelledby="quote-answer-title" className="space-y-4 rounded-xl border border-border bg-white p-5" data-testid="quote-answer">
      <h2 id="quote-answer-title" className="text-lg font-semibold text-foreground">
        Accept this quote
      </h2>
      {step === "details" ? (
        <form action={codeAction} onResetCapture={keepFormValues} className="space-y-4" data-testid="quote-send-code">
          <input type="hidden" name="token" value={token} />
          <FormErrorAlert state={codeState} />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Your name" name="name" required state={codeState}>
              <Input autoComplete="name" maxLength={QUOTE_LIMITS.name} value={person.name} onChange={(e) => setPerson((p) => ({ ...p, name: e.target.value }))} />
            </FormField>
            <FormField label="Your designation" name="designation" optional state={codeState}>
              <Input autoComplete="organization-title" maxLength={QUOTE_LIMITS.name} value={person.designation} onChange={(e) => setPerson((p) => ({ ...p, designation: e.target.value }))} />
            </FormField>
          </div>
          <p className="text-sm text-muted-foreground">We send a 6-digit code to {sentToMasked}, the email this quote was sent to.</p>
          <SubmitButton pendingLabel="Sending the code…">Email me the code</SubmitButton>
        </form>
      ) : (
        <form action={acceptAction} onResetCapture={keepFormValues} className="space-y-4" data-testid="quote-accept">
          <input type="hidden" name="token" value={token} />
          <FormErrorAlert state={acceptState} />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Your name" name="name" required state={acceptState}>
              <Input autoComplete="name" maxLength={QUOTE_LIMITS.name} value={person.name} onChange={(e) => setPerson((p) => ({ ...p, name: e.target.value }))} />
            </FormField>
            <FormField label="Your designation" name="designation" optional state={acceptState}>
              <Input autoComplete="organization-title" maxLength={QUOTE_LIMITS.name} value={person.designation} onChange={(e) => setPerson((p) => ({ ...p, designation: e.target.value }))} />
            </FormField>
          </div>
          <FormField label="Code from the email" name="code" required state={acceptState} hint={`Sent to ${sentToMasked}.`}>
            <Input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} className="max-w-40 tracking-widest" />
          </FormField>
          <AgreeBox state={acceptState} />
          <div className="flex flex-wrap items-center gap-2">
            <SubmitButton pendingLabel="Accepting…">Accept the quote</SubmitButton>
            <Button type="button" variant="ghost" onClick={() => setStep("details")}>
              Send a new code
            </Button>
          </div>
        </form>
      )}
      <DeclineForm action={declineQuoteLinkAction} hidden={{ token }} />
    </section>
  );
}

/** Employer Portal (members who manage billing). */
export function PortalAnswerPanel({ quoteId, defaultName }: { quoteId: string; defaultName: string }) {
  const [state, formAction] = useActionState(acceptQuotePortalAction, null);
  useRefreshOnSuccess(state);
  return (
    <section aria-labelledby="quote-answer-title" className="space-y-4 rounded-xl border border-border bg-white p-5" data-testid="quote-answer">
      <h2 id="quote-answer-title" className="text-lg font-semibold text-foreground">
        Accept this quote
      </h2>
      <form action={formAction} onResetCapture={keepFormValues} className="space-y-4" data-testid="quote-accept">
        <input type="hidden" name="id" value={quoteId} />
        <FormErrorAlert state={state} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Your name" name="name" required state={state}>
            <Input autoComplete="name" maxLength={QUOTE_LIMITS.name} defaultValue={defaultName} />
          </FormField>
          <FormField label="Your designation" name="designation" optional state={state}>
            <Input autoComplete="organization-title" maxLength={QUOTE_LIMITS.name} />
          </FormField>
        </div>
        <AgreeBox state={state} />
        <SubmitButton pendingLabel="Accepting…">Accept the quote</SubmitButton>
      </form>
      <DeclineForm action={declineQuotePortalAction} hidden={{ id: quoteId }} />
    </section>
  );
}
