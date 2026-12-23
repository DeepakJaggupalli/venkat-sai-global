"use client";

import { HeartHandshake, Wallet } from "lucide-react";
import Link from "next/link";
import { useActionState, useMemo } from "react";

import { ContractQuestion } from "@/components/checkins/contract-question";
import { localisedFailure } from "@/components/checkins/labels";
import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { FormErrorAlert } from "@/components/shared/form";
import type { ActionResult, ActionState } from "@/lib/actions";
import { cn } from "@/lib/utils";
import type { CheckinQuestion } from "@/modules/checkins/labels";

import { CARE_CONTACTS_ID, type CareFormLabels, type CheckinAnswerResult } from "./labels";
import { YesNoFieldset } from "./question-fieldset";

/** The prefilled WhatsApp text stays English: it is read by our team. */
const HELP_MESSAGE = "Hello Venkat Sai, I need help (from my care check-in).";
const CONTRACT_MESSAGE = "Hello Venkat Sai, my job or pay is not the same as my contract (from my check-in).";

const BUTTON =
  "inline-flex min-h-12 items-center justify-center rounded-full bg-foreground px-6 font-semibold text-white hover:bg-[#26262b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * A care check-in (arrival, month 1, 3 or 6): the kind's yes / no questions, the contract question until it is
 * answered, and an optional message. After sending: thanks, or (any "no") the WhatsApp button and a link to the help
 * contacts; month check-ins also link to the salary question when it is switched on (`salaryHref`).
 */
export function CareCheckinForm({
  action,
  code,
  questions,
  askContract,
  salaryHref,
  labels,
}: {
  action: (state: ActionState<CheckinAnswerResult>, formData: FormData) => Promise<ActionResult<CheckinAnswerResult>>;
  code: string;
  questions: readonly CheckinQuestion[];
  askContract: boolean;
  salaryHref: string | null;
  labels: CareFormLabels;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  // Same object until the result changes, so the error alert does not take focus again while a new try is sending.
  const failure = useMemo(() => localisedFailure(state, labels.errors), [state, labels.errors]);

  if (state?.ok && state.data) {
    const { needsHelp, contractProblem, contractSaved } = state.data;
    const salary = salaryHref ? (
      <div className="space-y-3 rounded-2xl bg-surface-subtle p-4" data-testid="care-salary-link">
        <p className="flex items-center gap-2 text-sm text-foreground">
          <Wallet aria-hidden="true" className="size-5 shrink-0 text-teal-strong" />
          {labels.salary.text}
        </p>
        <Link href={salaryHref} className={BUTTON}>
          {labels.salary.button}
        </Link>
      </div>
    ) : null;
    return needsHelp || contractProblem ? (
      <div className="space-y-3 rounded-3xl border border-border bg-white p-6" role="status" data-testid="care-checkin-help">
        <p className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <HeartHandshake aria-hidden="true" className="size-6 shrink-0 text-teal-strong" />
          {needsHelp || contractSaved ? labels.done.help : labels.done.notSaved}
        </p>
        <p className="text-sm text-muted-foreground">
          {labels.done.helpText}{" "}
          <a href={`#${CARE_CONTACTS_ID}`} className="font-semibold text-foreground underline underline-offset-4">
            {labels.contactsLink}
          </a>
        </p>
        {contractProblem ? <p className="rounded-2xl bg-surface-subtle p-4 text-sm text-foreground">{labels.done.contract}</p> : null}
        <WhatsAppButton label={labels.whatsapp} message={needsHelp ? HELP_MESSAGE : CONTRACT_MESSAGE} />
        {salary}
      </div>
    ) : (
      <div className="space-y-4" role="status" data-testid="care-checkin-ok">
        <p className="rounded-3xl bg-success-soft p-6 text-lg font-semibold text-success-strong">{labels.done.ok}</p>
        {salary}
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-5" data-testid="care-checkin-form">
      <FormErrorAlert state={failure} />
      <input type="hidden" name="code" value={code} />
      {questions.map((name) => (
        <YesNoFieldset key={name} name={name} legend={labels.questions[name]} yes={labels.yes} no={labels.no} />
      ))}
      {askContract ? <ContractQuestion labels={labels.contract} required idPrefix="care-contract" /> : null}
      <label className="block space-y-2 rounded-3xl border border-border bg-white p-5">
        <span className="font-semibold text-foreground">{labels.message}</span>
        <textarea name="message" rows={3} maxLength={2000} className="w-full rounded-xl border border-input px-3 py-2 text-base" />
      </label>
      <p className="text-sm text-muted-foreground">{labels.privacy}</p>
      <button type="submit" disabled={pending} className={cn(BUTTON, "w-full disabled:opacity-70 sm:w-auto")} data-testid="care-checkin-submit">
        {pending ? labels.sending : labels.send}
      </button>
    </form>
  );
}
