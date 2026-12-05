"use client";

import { Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useId, useState } from "react";

import { FormErrorAlert, FormField, SubmitButton, fieldErrorsFor, useActionToast } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult, ActionState } from "@/lib/actions";
import { cn } from "@/lib/utils";
import { MAX_TRADE_LENGTH, MAX_TRADES } from "@/modules/returning-workers/rules";

export type NextJobFormLabels = {
  title: string;
  situation: string;
  back: string;
  abroad: string;
  returnedOn: string;
  returnedOnHint: string;
  availableFrom: string;
  contractEndsOn: string;
  contractEndsOnHint: string;
  countries: string;
  countriesHint: string;
  trade: string;
  trade2: string;
  trade3: string;
  note: string;
  noteHint: string;
  privacy: string;
  free: string;
  submit: string;
  sending: string;
  cancel: string;
  errorTitle: string;
};

export type NextJobFormDefaults = {
  situation: "back" | "abroad" | null;
  returnedOn: string | null;
  availableFrom: string | null;
  contractEndsOn: string | null;
  countryCodes: string[];
  trades: string[];
  note: string | null;
};

/** min / max of the date inputs (the server checks the same ranges). */
export type NextJobDateBounds = { availableFrom: { min: string; max: string }; returnedOn: { min: string | null; max: string }; contractEndsOn: { min: string; max: string } };

type Option = { value: string; label: string };

// Workers often fill this in on a phone: large targets and 16px text (no zoom on focus).
const CHOICE =
  "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border bg-white px-4 py-2 text-base font-medium text-foreground has-checked:border-teal has-checked:bg-teal-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring";
const INPUT = "h-12 text-base md:text-base";

/**
 * "Your next job" (People Portal): back in India or still abroad, the dates for that situation, wanted countries,
 * two trades (three when staff saved three, so none is lost) and an optional note. Every text comes in through
 * `labels` (worker-return namespace); the server action returns translated errors. What was typed is kept after an
 * error; after a success the page shows the status.
 */
export function NextJobForm<T>({
  action,
  labels,
  countries,
  defaults,
  bounds,
  cancelHref,
}: {
  action: (prev: ActionState<T>, formData: FormData) => Promise<ActionResult<T>>;
  labels: NextJobFormLabels;
  countries: Option[];
  defaults: NextJobFormDefaults;
  bounds: NextJobDateBounds;
  /** Shown while changing saved details: back to the status without saving. */
  cancelHref?: string;
}) {
  const router = useRouter();
  const [state, formAction] = useActionState(action, null);
  const [situation, setSituation] = useState(defaults.situation);
  const id = useId();
  useActionToast(state, { onSuccess: () => (cancelHref ? router.replace(cancelHref) : router.refresh()) });

  const groupError = (name: string) => fieldErrorsFor(state, name)?.[0];
  const situationError = groupError("situation");
  const countriesError = groupError("countryCodes");
  const tradesError = groupError("trades");
  // Two trade boxes for a worker; staff may have saved up to MAX_TRADES, and every saved trade must be posted back.
  const tradeLabels = [labels.trade, labels.trade2, labels.trade3].slice(0, Math.min(MAX_TRADES, Math.max(2, defaults.trades.length)));

  return (
    <form
      action={formAction}
      data-failed={state && !state.ok ? "true" : undefined}
      onResetCapture={(event) => {
        if (event.currentTarget.dataset.failed === "true") keepFormValues(event);
      }}
      noValidate
      aria-label={labels.title}
      className="space-y-6"
      data-testid="next-job-form"
    >
      <FormErrorAlert state={state} title={labels.errorTitle} />

      <fieldset
        data-field-name="situation"
        role="radiogroup"
        aria-required="true"
        aria-invalid={situationError ? true : undefined}
        aria-describedby={situationError ? `${id}-situation-error` : undefined}
        className="space-y-3"
      >
        <legend className="mb-3 text-base font-semibold text-foreground">
          {labels.situation}
          <span aria-hidden="true" className="text-danger-strong">
            {" "}
            *
          </span>
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["back", "abroad"] as const).map((value) => (
            <label key={value} className={CHOICE}>
              <input
                type="radio"
                name="situation"
                value={value}
                defaultChecked={defaults.situation === value}
                onChange={() => setSituation(value)}
                className="size-5 shrink-0 accent-[var(--brand-teal)]"
                data-testid={`next-job-${value}`}
              />
              {value === "back" ? labels.back : labels.abroad}
            </label>
          ))}
        </div>
        {situationError ? (
          <p id={`${id}-situation-error`} className="text-sm font-medium text-danger-strong">
            {situationError}
          </p>
        ) : null}
      </fieldset>

      {situation === "back" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={labels.availableFrom} name="availableFrom" required state={state}>
            <Input type="date" min={bounds.availableFrom.min} max={bounds.availableFrom.max} defaultValue={defaults.availableFrom ?? undefined} className={INPUT} />
          </FormField>
          {/* "(optional)" is part of the translated label: FormField's own optional marker is English only. */}
          <FormField label={labels.returnedOn} name="returnedOn" hint={labels.returnedOnHint} state={state}>
            <Input type="date" min={bounds.returnedOn.min ?? undefined} max={bounds.returnedOn.max} defaultValue={defaults.returnedOn ?? undefined} className={INPUT} />
          </FormField>
        </div>
      ) : situation === "abroad" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={labels.contractEndsOn} name="contractEndsOn" required hint={labels.contractEndsOnHint} state={state}>
            <Input type="date" min={bounds.contractEndsOn.min} max={bounds.contractEndsOn.max} defaultValue={defaults.contractEndsOn ?? undefined} className={INPUT} />
          </FormField>
        </div>
      ) : null}

      <fieldset
        data-field-name="countryCodes"
        aria-invalid={countriesError ? true : undefined}
        aria-describedby={[`${id}-countries-hint`, countriesError ? `${id}-countries-error` : null].filter(Boolean).join(" ")}
        className="space-y-2"
      >
        <legend className="text-base font-semibold text-foreground">{labels.countries}</legend>
        <p id={`${id}-countries-hint`} className="text-sm text-muted-foreground">
          {labels.countriesHint}
        </p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {countries.map((c) => (
            <label key={c.value} className={cn(CHOICE, "min-h-11 font-normal")}>
              <input type="checkbox" name="countryCodes[]" value={c.value} defaultChecked={defaults.countryCodes.includes(c.value)} className="size-5 shrink-0 accent-[var(--brand-teal)]" />
              {c.label}
            </label>
          ))}
        </div>
        {countriesError ? (
          <p id={`${id}-countries-error`} className="text-sm font-medium text-danger-strong">
            {countriesError}
          </p>
        ) : null}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2" data-field-name="trades">
        {tradeLabels.map((label, i) => (
          <FormField key={i} label={label} name="trades[]" required={i === 0} errors={i === 0 && tradesError ? [tradesError] : undefined}>
            <Input maxLength={MAX_TRADE_LENGTH} defaultValue={defaults.trades[i] ?? undefined} autoComplete="off" className={INPUT} />
          </FormField>
        ))}
      </div>

      <FormField label={labels.note} name="note" hint={labels.noteHint} state={state}>
        <Textarea rows={3} maxLength={500} defaultValue={defaults.note ?? undefined} className="text-base md:text-base" />
      </FormField>

      <div className="space-y-2 rounded-xl border border-border bg-surface-subtle p-4 text-sm text-foreground">
        <p>{labels.privacy}</p>
        <p className="font-semibold">{labels.free}</p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SubmitButton pendingLabel={labels.sending} className="h-auto min-h-12 w-full rounded-full px-6 text-base font-semibold sm:w-auto" data-testid="next-job-submit">
          <Send aria-hidden="true" />
          {labels.submit}
        </SubmitButton>
        {cancelHref ? (
          <Link href={cancelHref} className="inline-flex min-h-12 items-center justify-center rounded-full px-5 font-medium text-foreground underline-offset-4 hover:underline">
            {labels.cancel}
          </Link>
        ) : null}
      </div>
    </form>
  );
}
