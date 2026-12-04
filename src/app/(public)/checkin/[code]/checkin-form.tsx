"use client";

import { HeartHandshake } from "lucide-react";
import { useActionState, useMemo } from "react";

import { ContractQuestion } from "@/components/checkins/contract-question";
import { localisedFailure, type CheckinFormLabels } from "@/components/checkins/labels";
import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { FormErrorAlert } from "@/components/shared/form";

import { answerCheckinAction } from "./actions";

const QUESTIONS = ["reachedSafely", "paidOnTime", "treatedWell"] as const;

/** The official Government of India grievance portal for Indians abroad. */
const MADAD_URL = "https://madad.gov.in";

/** The prefilled WhatsApp text stays English: it is read by our team. */
const HELP_MESSAGE = "Hello Venkat Sai, I need help (from my check-in).";
const CONTRACT_MESSAGE = "Hello Venkat Sai, my job or pay is not the same as my contract (from my check-in).";

/** Three yes / no questions, the contract question until it is answered, and an optional message. */
export function CheckinForm({ code, askContract, labels }: { code: string; askContract: boolean; labels: CheckinFormLabels }) {
  const [state, action, pending] = useActionState(answerCheckinAction, null);
  // Same object until the result changes, so the error alert does not take focus again while a new try is sending.
  const failure = useMemo(() => localisedFailure(state, labels.errors), [state, labels.errors]);
  if (state?.ok && state.data) {
    const { needsHelp, contractProblem, contractSaved } = state.data;
    return needsHelp || contractProblem ? (
      <div className="space-y-3 rounded-3xl border border-border bg-white p-6" role="status" data-testid="checkin-help">
        <p className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <HeartHandshake aria-hidden="true" className="size-6 shrink-0 text-teal-strong" />
          {needsHelp || contractSaved ? labels.done.help : labels.done.notSaved}
        </p>
        <p className="text-sm text-muted-foreground">
          {labels.done.helpText}{" "}
          <a href={MADAD_URL} target="_blank" rel="noopener noreferrer" lang="en" className="font-semibold text-foreground underline underline-offset-4">
            madad.gov.in
          </a>
        </p>
        {contractProblem ? (
          <p className="rounded-2xl bg-surface-subtle p-4 text-sm text-foreground" data-testid="checkin-contract-advice">
            {labels.done.contract}
          </p>
        ) : null}
        <WhatsAppButton label={labels.whatsapp} message={needsHelp ? HELP_MESSAGE : CONTRACT_MESSAGE} />
      </div>
    ) : (
      <p className="rounded-3xl bg-success-soft p-6 text-lg font-semibold text-success-strong" role="status" data-testid="checkin-ok">
        {labels.done.ok}
      </p>
    );
  }
  return (
    <form action={action} className="space-y-5" data-testid="checkin-form">
      <FormErrorAlert state={failure} />
      <input type="hidden" name="code" value={code} />
      {QUESTIONS.map((name) => (
        <fieldset key={name} className="rounded-3xl border border-border bg-white p-5">
          <legend className="px-1 font-semibold text-foreground">{labels.questions[name]}</legend>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {(["yes", "no"] as const).map((v) => (
              <label key={v} className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-border text-base font-semibold has-checked:border-teal has-checked:bg-teal-soft">
                <input type="radio" name={name} value={v} required className="size-4 accent-[var(--brand-teal)]" />
                {labels[v]}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {askContract ? <ContractQuestion labels={labels.contract} required idPrefix="checkin-contract" /> : null}
      <label className="block space-y-2 rounded-3xl border border-border bg-white p-5">
        <span className="font-semibold text-foreground">{labels.message}</span>
        <textarea name="message" rows={3} maxLength={2000} className="w-full rounded-xl border border-input px-3 py-2 text-base" />
      </label>
      <button type="submit" disabled={pending} className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-foreground px-6 font-semibold text-white hover:bg-[#26262b] disabled:opacity-70 sm:w-auto" data-testid="checkin-submit">
        {pending ? labels.sending : labels.send}
      </button>
    </form>
  );
}
