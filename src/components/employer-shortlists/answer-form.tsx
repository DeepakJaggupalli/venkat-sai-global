"use client";

import { CheckCircle2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, type ReactNode } from "react";

import { FormErrorAlert, SubmitButton } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { Button } from "@/components/ui/button";
import type { ActionResult, ActionState } from "@/lib/actions";
import { SHORTLIST_LIMITS } from "@/modules/employer-shortlists/constants";

type Props = {
  /** The public Server Action (answerShortlistAction); null in the staff preview. */
  action: ((prev: ActionState<undefined>, formData: FormData) => Promise<ActionResult<undefined>>) | null;
  token: string | null;
  numbers: readonly number[];
  respondentName: string | null;
  respondentRole: string | null;
  /** The candidate cards with their answer fieldsets. */
  children: ReactNode;
};

const fieldClass = "h-11 w-full rounded-xl border border-input px-3 text-base";

/**
 * One form around every candidate card: the employer picks Interview, Maybe or Not suitable (with an optional note)
 * per person and presses "Send answers" once. What they typed stays after sending (they can change it while the link
 * works). In the staff preview (no action) everything is shown disabled.
 */
export function AnswerForm({ action, token, numbers, respondentName, respondentRole, children }: Props) {
  const router = useRouter();
  const [state, formAction] = useActionState(action ?? (async () => ({ ok: false as const, error: "This is a preview." })), null);
  useEffect(() => {
    if (state?.ok) router.refresh();
  }, [state, router]);
  const labels = Object.fromEntries(numbers.map((n) => [`decision_${n}`, `Candidate ${n}`]));
  const preview = !action || !token;

  return (
    <form action={preview ? undefined : formAction} onResetCapture={keepFormValues} className="space-y-6" data-testid="shortlist-answer-form">
      <fieldset disabled={preview} className="min-w-0 space-y-6">
        <legend className="sr-only">Your answers</legend>
        {token ? <input type="hidden" name="token" value={token} /> : null}
        {children}
        <section aria-labelledby="shortlist-send-title" className="space-y-4 rounded-3xl border border-border bg-white p-5 sm:p-6">
          <div className="space-y-1">
            <h2 id="shortlist-send-title" className="font-heading text-xl font-bold text-foreground">
              Send your answers
            </h2>
            <p className="text-muted-foreground">Answer for the candidates you have decided on. You can change your answers while this link works.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-sm font-medium text-foreground">Your name (optional)</span>
              <input name="respondentName" maxLength={SHORTLIST_LIMITS.respondent} defaultValue={respondentName ?? ""} autoComplete="name" className={fieldClass} />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-foreground">Your role (optional)</span>
              <input name="respondentRole" maxLength={SHORTLIST_LIMITS.respondent} defaultValue={respondentRole ?? ""} placeholder="e.g. Site manager" autoComplete="organization-title" className={fieldClass} />
            </label>
          </div>
          <FormErrorAlert state={state} fieldLabels={labels} showSummary />
          {state?.ok ? (
            <p className="flex items-center gap-2 rounded-2xl bg-success-soft p-4 font-semibold text-success-strong" role="status" data-testid="shortlist-thanks">
              <CheckCircle2 aria-hidden="true" className="size-5 shrink-0" />
              {state.message}
            </p>
          ) : null}
          {preview ? (
            <Button type="button" size="lg" disabled>
              Send answers
            </Button>
          ) : (
            <SubmitButton size="lg" pendingLabel="Sending…" data-testid="shortlist-send">
              Send answers
            </SubmitButton>
          )}
        </section>
      </fieldset>
    </form>
  );
}
