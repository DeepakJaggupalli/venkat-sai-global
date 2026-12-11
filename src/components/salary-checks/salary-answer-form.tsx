"use client";

import { HeartHandshake, Siren } from "lucide-react";
import Link from "next/link";
import { useActionState, useMemo } from "react";

import { localisedFailure } from "@/components/checkins/labels";
import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { FormErrorAlert } from "@/components/shared/form";
import type { ActionResult, ActionState } from "@/lib/actions";
import { cn } from "@/lib/utils";
import { BEFORE_YOU_FLY_SOURCES } from "@/modules/seo-landing/content/before-you-fly";

import type { SalaryAnswerResult, SalaryFormLabels } from "./labels";
import { SalaryQuestion } from "./salary-question";

/**
 * The monthly salary question with its thank-you states, for the worker's private salary page and the People Portal
 * card (each passes its own server action and hidden fields). A problem answer shows WhatsApp, the official MADAD
 * portal and, when urgent help is on, the "I need help" link. `card` is the tighter look inside a portal card.
 */
export function SalaryAnswerForm({
  action,
  hidden,
  labels,
  whatsappMessage,
  needHelpHref,
  idPrefix,
  card = false,
}: {
  action: (prev: ActionState<SalaryAnswerResult>, formData: FormData) => Promise<ActionResult<SalaryAnswerResult>>;
  hidden: Record<string, string>;
  labels: SalaryFormLabels;
  /** English: our team reads it. */
  whatsappMessage: string;
  needHelpHref: string | null;
  idPrefix: string;
  card?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  // Same object until the result changes, so the error alert does not take focus again while a new try is sending.
  const failure = useMemo(() => localisedFailure(state, labels.errors), [state, labels.errors]);
  const box = card ? "rounded-2xl p-4 text-sm" : "rounded-3xl p-6 text-lg";

  if (state?.ok && state.data) {
    const { result } = state.data;
    if (result !== "problem") {
      return (
        <p role="status" className={cn(box, "font-semibold", result === "ok" ? "bg-success-soft text-success-strong" : "bg-surface-subtle text-foreground")} data-testid={`salary-done-${result}`}>
          {result === "ok" ? labels.done.ok : labels.done.already}
        </p>
      );
    }
    return (
      <div role="status" className={cn("space-y-3 border border-border bg-white", card ? "rounded-2xl p-4" : "rounded-3xl p-6")} data-testid="salary-done-problem">
        <p className={cn("flex items-center gap-2 font-semibold text-foreground", card ? "text-base" : "text-lg")}>
          <HeartHandshake aria-hidden="true" className="size-6 shrink-0 text-teal-strong" />
          {labels.done.problem}
        </p>
        <p className="text-sm text-muted-foreground">
          {labels.done.problemText}{" "}
          <a href={BEFORE_YOU_FLY_SOURCES.madad.url} target="_blank" rel="noopener noreferrer" lang="en" className="font-semibold text-foreground underline underline-offset-4">
            madad.gov.in
          </a>
        </p>
        <WhatsAppButton label={labels.whatsapp} message={whatsappMessage} />
        {needHelpHref ? (
          <div className="space-y-2" data-testid="salary-need-help">
            <p className="text-sm text-foreground">{labels.done.needHelp}</p>
            <Link
              href={needHelpHref}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-danger-strong px-5 font-semibold text-white hover:bg-danger-strong/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Siren aria-hidden="true" className="size-5" />
              {labels.needHelp}
            </Link>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <form action={formAction} className={card ? "space-y-4" : "space-y-5"} data-testid="salary-form">
      <FormErrorAlert state={failure} />
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <SalaryQuestion labels={labels.question} idPrefix={idPrefix} className={card ? "border-0 p-0" : undefined} />
      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-foreground px-6 font-semibold text-white hover:bg-[#26262b] disabled:opacity-70 sm:w-auto"
        data-testid="salary-submit"
      >
        {pending ? labels.sending : labels.send}
      </button>
    </form>
  );
}
