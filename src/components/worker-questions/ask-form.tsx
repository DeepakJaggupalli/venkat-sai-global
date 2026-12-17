"use client";

import { CircleCheck } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";

import { formatLabel } from "@/components/messages/labels";
import { FormErrorAlert, FormField, SubmitButton } from "@/components/shared/form";
import { keepFormValues, resetFormValues } from "@/components/shared/form/keep-values";
import { Textarea } from "@/components/ui/textarea";
import { WORKER_QUESTION_MAX } from "@/db/schema/worker-questions";
import type { ActionResult, ActionState } from "@/lib/actions";
import type { AskFormLabels } from "@/modules/worker-questions/types";

type AskAction = (prev: ActionState<undefined>, formData: FormData) => Promise<ActionResult<undefined>>;

const SELECT = "h-11 w-full rounded-xl border border-input bg-white px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

/** The server's answer in the worker's language: known fields and codes map to translated messages. */
function translateState(state: ActionState<undefined>, e: AskFormLabels["errors"]): ActionState<undefined> {
  if (!state || state.ok) return state;
  const fieldErrors: Record<string, string[]> = {};
  if (state.fieldErrors?.topic) fieldErrors.topic = [e.topic];
  if (state.fieldErrors?.question) fieldErrors.question = [e.question];
  const byCode: Record<string, string> = { rate_limited: e.tooMany, max_open: e.maxOpen, feature_off: e.off };
  const error = (state.code ? byCode[state.code] : undefined) ?? Object.values(fieldErrors)[0]?.[0] ?? e.generic;
  return { ok: false, error, fieldErrors, code: state.code };
}

/** People Portal "Ask a question": a topic and the question (with a character counter). Words come in as labels. */
export function AskQuestionForm({ action, labels }: { action: AskAction; labels: AskFormLabels }) {
  const [raw, formAction] = useActionState(action, null);
  const state = translateState(raw, labels.errors);
  const formRef = useRef<HTMLFormElement>(null);
  const [length, setLength] = useState(0);
  const sent = raw?.ok === true;

  useEffect(() => {
    if (!raw?.ok) return;
    resetFormValues(formRef.current);
  }, [raw]);

  return (
    <form ref={formRef} action={formAction} onResetCapture={keepFormValues} onReset={() => setLength(0)} className="space-y-4" data-testid="ask-question-form">
      <FormErrorAlert state={state} title={labels.errors.title} />
      {sent ? (
        <p role="status" className="flex items-start gap-2 rounded-xl border border-success/40 bg-success-soft p-3 text-sm text-foreground">
          <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success-strong" />
          {labels.sent}
        </p>
      ) : null}
      <FormField label={labels.topic} name="topic" required state={state}>
        {(field) => (
          <select {...field} defaultValue="" className={SELECT}>
            <option value="" disabled>
              {labels.topicChoose}
            </option>
            {labels.topics.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}
      </FormField>
      <FormField label={labels.question} name="question" required state={state} hint={`${labels.questionHint} ${formatLabel(labels.counter, { count: length })}`}>
        <Textarea rows={5} maxLength={WORKER_QUESTION_MAX} onChange={(e) => setLength(e.currentTarget.value.length)} className="text-base" />
      </FormField>
      <SubmitButton pendingLabel={labels.sending}>{labels.submit}</SubmitButton>
    </form>
  );
}
