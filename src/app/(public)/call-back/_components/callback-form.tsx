"use client";

import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useId, useMemo, useRef } from "react";

import { formatLabel } from "@/components/messages/labels";
import { Honeypot, SUBMIT_PILL } from "@/components/public/forms/form-parts";
import { FormErrorAlert, FormField, SubmitButton } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { Input } from "@/components/ui/input";
import type { CallbackLanguage, CallbackTopic } from "@/db/schema/callback-requests";
import type { Locale } from "@/i18n/config";
import type { ActionState } from "@/lib/actions";
import { CALLBACK_NAME_MAX, CALLBACK_TIME_ZONE } from "@/modules/callbacks/rules";
import type { CallbackFormLabels, CallbackSubmitResult } from "@/modules/callbacks/types";

import { requestCallbackAction } from "../actions";

/** Real radio buttons styled as pills: the ticked one is filled and keyboard focus is visible. */
const PILL =
  "inline-flex min-h-11 cursor-pointer items-center rounded-full border border-border bg-white px-4 text-sm font-medium text-foreground transition-colors hover:border-[#c9cdd5] has-checked:border-foreground has-checked:bg-foreground has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring";

const FIELDS = ["name", "phone", "timeWindow", "language", "topic", "consentToContact"] as const;

/** The server's answer in the page language: field names and known codes map to translations. */
function localize(state: ActionState<CallbackSubmitResult>, e: CallbackFormLabels["errors"]): ActionState<CallbackSubmitResult> {
  if (!state || state.ok) return state;
  const byField: Record<(typeof FIELDS)[number], string> = { name: e.name, phone: e.phone, timeWindow: e.window, language: e.language, topic: e.topic, consentToContact: e.consent };
  const fieldErrors: Record<string, string[]> = {};
  for (const field of FIELDS) if (state.fieldErrors?.[field]?.length) fieldErrors[field] = [byField[field]];
  const byCode: Record<string, string> = { rate_limited: e.rateLimited, feature_off: e.off };
  const error = (state.code && byCode[state.code]) ?? (Object.keys(fieldErrors).length ? e.title : e.generic);
  return { ok: false, error, fieldErrors, code: state.code };
}

function ChoiceGroup<T extends string>({
  name,
  legend,
  hint,
  options,
  defaultValue,
  error,
  testId,
}: {
  name: string;
  legend: string;
  hint?: string;
  options: readonly { value: T; label: string }[];
  defaultValue: T | null;
  error?: string;
  testId: string;
}) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <fieldset className="space-y-2" aria-describedby={describedBy} data-field-name={name} data-testid={testId}>
      <legend className="text-sm font-medium text-foreground">
        {legend}
        <span aria-hidden="true" className="text-danger-strong">
          *
        </span>
      </legend>
      {hint ? (
        <p id={`${id}-hint`} className="text-xs leading-relaxed text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2 pt-1">
        {options.map((option) => (
          <label key={option.value} className={PILL}>
            <input type="radio" name={name} value={option.value} defaultChecked={option.value === defaultValue} required className="sr-only" />
            {option.label}
          </label>
        ))}
      </div>
      {error ? (
        <p id={`${id}-error`} className="text-sm font-medium text-danger-strong">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * The call-back form: name, mobile number, time window, language, topic and an unticked consent box. After sending it
 * shows the reference and when we plan to call, in the page language (India time).
 */
export function CallbackForm({
  labels,
  locale,
  intlLocale,
  sourcePage,
  defaultTopic,
  defaultLanguage,
  customFields = null,
}: {
  labels: CallbackFormLabels;
  locale: Locale;
  intlLocale: string;
  sourcePage: string | null;
  defaultTopic: CallbackTopic | null;
  defaultLanguage: CallbackLanguage;
  /** Staff-defined extra questions in the page language, rendered by the page (they check their own answers before sending). */
  customFields?: React.ReactNode;
}) {
  const id = useId();
  const [raw, formAction] = useActionState(requestCallbackAction, null);
  // Same object until the result changes, so the error alert does not take focus again on a re-render.
  const state = useMemo(() => localize(raw, labels.errors), [raw, labels.errors]);
  const doneHeading = useRef<HTMLHeadingElement>(null);
  const sent = raw?.ok ? raw.data : null;

  useEffect(() => {
    if (sent) doneHeading.current?.focus();
  }, [sent]);

  if (sent) {
    const day = sent.dueAt ? new Intl.DateTimeFormat(intlLocale, { weekday: "long", day: "numeric", month: "long", timeZone: CALLBACK_TIME_ZONE }).format(new Date(sent.dueAt)) : null;
    return (
      <section aria-labelledby={`${id}-done`} className="space-y-3 rounded-3xl border border-success/40 bg-success-soft p-6 sm:p-8" role="status" data-testid="callback-sent">
        <h2 id={`${id}-done`} ref={doneHeading} tabIndex={-1} className="flex items-start gap-2 font-heading text-xl font-semibold text-foreground outline-none">
          <CircleCheck aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-success-strong" />
          {sent.code ? labels.done.title : labels.done.noCode}
        </h2>
        {sent.code ? (
          <>
            <p className="text-base text-foreground" data-testid="callback-sent-code">
              {formatLabel(labels.done.reference, { code: sent.code })}
            </p>
            {day ? <p className="text-base text-foreground">{formatLabel(labels.done.when, { day, window: labels.windowWords[sent.timeWindow] })}</p> : null}
            <p className="text-sm text-muted-foreground">{labels.done.retry}</p>
          </>
        ) : null}
      </section>
    );
  }

  const fieldError = (name: (typeof FIELDS)[number]) => (state && !state.ok ? state.fieldErrors?.[name]?.[0] : undefined);
  const consentError = fieldError("consentToContact");

  return (
    <section aria-labelledby={`${id}-title`} className="rounded-3xl border border-border bg-white p-6 sm:p-8">
      <h2 id={`${id}-title`} className="font-heading text-xl font-semibold text-foreground sm:text-2xl">
        {labels.title}
      </h2>
      <form
        action={formAction}
        // React commits the new state before it resets the form: keep what was typed after a failure.
        data-failed={state && !state.ok ? "true" : undefined}
        onResetCapture={(event) => {
          if (event.currentTarget.dataset.failed === "true") keepFormValues(event);
        }}
        noValidate
        className="relative mt-6 space-y-6"
        data-testid="callback-form"
      >
        <FormErrorAlert state={state} title={labels.errors.title} />
        <Honeypot />
        <input type="hidden" name="locale" value={locale} />
        {sourcePage ? <input type="hidden" name="sourcePage" value={sourcePage} /> : null}

        <FormField label={labels.name} name="name" required state={state}>
          <Input autoComplete="name" maxLength={CALLBACK_NAME_MAX} className="h-12 text-base" data-testid="callback-name" />
        </FormField>
        <FormField label={labels.phone} name="phone" required hint={labels.phoneHint} state={state}>
          <Input type="tel" inputMode="tel" autoComplete="tel" maxLength={24} className="h-12 text-base" data-testid="callback-phone" />
        </FormField>
        <ChoiceGroup name="timeWindow" legend={labels.window} hint={labels.windowHint} options={labels.windows} defaultValue="any" error={fieldError("timeWindow")} testId="callback-window" />
        <ChoiceGroup name="language" legend={labels.language} options={labels.languages} defaultValue={defaultLanguage} error={fieldError("language")} testId="callback-language" />
        <ChoiceGroup name="topic" legend={labels.topic} options={labels.topics} defaultValue={defaultTopic} error={fieldError("topic")} testId="callback-topic" />
        {customFields}

        <div data-field-name="consentToContact">
          <div className="flex items-start gap-3">
            <input
              id={`${id}-consent`}
              type="checkbox"
              name="consentToContact"
              value="true"
              aria-required="true"
              aria-invalid={consentError ? true : undefined}
              aria-describedby={consentError ? `${id}-consent-error` : undefined}
              className="mt-0.5 size-5 shrink-0 rounded border-input accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
              data-testid="callback-consent"
            />
            <label htmlFor={`${id}-consent`} className="text-sm leading-relaxed text-foreground">
              {labels.consent}{" "}
              <Link href="/legal/privacy-policy" className="font-medium text-teal-strong underline underline-offset-4">
                {labels.privacy}
              </Link>
            </label>
          </div>
          {consentError ? (
            <p id={`${id}-consent-error`} className="mt-2 text-sm font-medium text-danger-strong">
              {consentError}
            </p>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">{labels.minor}</p>

        <SubmitButton pendingLabel={labels.sending} className={SUBMIT_PILL} data-testid="callback-submit">
          {labels.submit}
        </SubmitButton>
      </form>
    </section>
  );
}
