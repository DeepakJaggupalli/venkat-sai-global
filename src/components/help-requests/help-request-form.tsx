"use client";

import { CircleCheck, Siren } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";

import { formatLabel } from "@/components/messages/labels";
import { FormErrorAlert } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import type { ActionResult, ActionState } from "@/lib/actions";
import { cn } from "@/lib/utils";

import { OfficeWhatsAppLink } from "./help-numbers";

export type HelpFormResult = { code: string; merged: boolean; phoneLast4: string | null };
type HelpAction = (prev: ActionState<HelpFormResult>, formData: FormData) => Promise<ActionResult<HelpFormResult>>;

export type HelpFormLabels = {
  kindLegend: string;
  kinds: { value: string; label: string }[];
  message: string;
  messageHint: string;
  phone: string;
  /** No number on file: the phone field must be filled in. */
  phoneRequired: boolean;
  /** "Leave it empty and we will call your number ending in 1234" (null when no number is on file). */
  phoneKnown: string | null;
  phoneHint: string;
  whatsapp: string;
  whatsappHint: string;
  country: string;
  countryChoose: string;
  submit: string;
  sending: string;
  addMore: string;
  sentTitle: string;
  /** "{code}" and "{last4}" */
  sentBody: string;
  /** "{code}" */
  sentMerged: string;
  nextTitle: string;
  nextSteps: string[];
  whatsappButton: string;
  /** Pre-filled WhatsApp text, "{code}" */
  whatsappMessage: string;
  opensWhatsApp: string;
  errors: { title: string; phone: string; phoneRequired: string; kind: string; country: string; message: string; tooMany: string; link: string; off: string; generic: string };
};

const FIELD = "w-full rounded-xl border border-input bg-white px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

/**
 * The server's answer in the worker's language: known codes and fields map to translated messages; anything else
 * keeps the server's (English) message so nothing is hidden.
 */
function translate(state: ActionState<HelpFormResult>, e: HelpFormLabels["errors"]): ActionState<HelpFormResult> {
  if (!state || state.ok) return state;
  const fe = state.fieldErrors ?? {};
  const fieldErrors: Record<string, string[]> = {};
  if (fe.kind) fieldErrors.kind = [e.kind];
  if (fe.contactPhone) fieldErrors.contactPhone = [state.code === "phone_required" ? e.phoneRequired : e.phone];
  if (fe.whatsappPhone) fieldErrors.whatsappPhone = [e.phone];
  if (fe.countryCode) fieldErrors.countryCode = [e.country];
  if (fe.message) fieldErrors.message = [e.message];
  const byCode: Record<string, string> = { rate_limited: e.tooMany, not_found: e.link, feature_off: e.off, phone_required: e.phoneRequired, invalid_phone: e.phone, invalid_country: e.country };
  const first = Object.values(fieldErrors)[0]?.[0];
  const error = (state.code && byCode[state.code]) ?? (fe.code ? e.link : undefined) ?? first ?? (state.code ? state.error : e.generic);
  return { ok: false, error, fieldErrors, code: state.code };
}

/**
 * The worker's "I need help" form (check-in link and People Portal): one tap on the problem, then optional details.
 * Every text comes in through `labels` (worker-help namespace). On success the code, what happens next and an office
 * WhatsApp button replace the form; "Add more" brings the form back and sending again adds to the same request.
 */
export function HelpRequestForm({
  action,
  labels,
  hidden,
  countries,
  defaultCountry,
  officeWhatsapp,
  headingLevel = "h2",
}: {
  action: HelpAction;
  labels: HelpFormLabels;
  /** E.164 of the office WhatsApp (office-contact.ts). */
  officeWhatsapp: string;
  hidden?: Record<string, string>;
  countries: { value: string; label: string }[];
  defaultCountry?: string | null;
  headingLevel?: "h2" | "h3";
}) {
  const [raw, formAction, pending] = useActionState(action, null);
  // The result the worker put away with "Add more": the form stays up while the next send runs (and keeps what was
  // typed if it fails); each answer is a new object, so only a new success shows the confirmation again.
  const [dismissed, setDismissed] = useState<ActionState<HelpFormResult>>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const state = translate(raw, labels.errors);
  const sent = raw?.ok && raw.data && raw !== dismissed ? raw.data : null;

  useEffect(() => {
    if (sent) headingRef.current?.focus();
  }, [sent]);

  if (sent) {
    const Heading = headingLevel;
    return (
      <div className="space-y-4 rounded-2xl border border-success/40 bg-success-soft p-5" role="status" data-testid="help-sent">
        <Heading ref={headingRef} tabIndex={-1} className="flex items-center gap-2 text-lg font-semibold text-foreground outline-none">
          <CircleCheck aria-hidden="true" className="size-6 shrink-0 text-success-strong" />
          {labels.sentTitle}
        </Heading>
        <p className="text-foreground" data-testid="help-sent-code">
          {sent.merged ? formatLabel(labels.sentMerged, { code: sent.code }) : formatLabel(labels.sentBody, { code: sent.code, last4: sent.phoneLast4 ?? "" })}
        </p>
        <div className="space-y-2">
          <p className="font-semibold text-foreground">{labels.nextTitle}</p>
          <ul className="list-disc space-y-1 pl-5 text-foreground">
            {labels.nextSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <OfficeWhatsAppLink e164={officeWhatsapp} message={formatLabel(labels.whatsappMessage, { code: sent.code })} label={labels.whatsappButton} opensLabel={labels.opensWhatsApp} />
          <button
            type="button"
            onClick={() => setDismissed(raw)}
            className="inline-flex min-h-12 items-center justify-center rounded-full border border-border bg-white px-5 font-semibold text-foreground hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {labels.addMore}
          </button>
        </div>
      </div>
    );
  }

  const err = (name: string) => (state && !state.ok ? state.fieldErrors?.[name]?.[0] : undefined);
  const described = (name: string, hint: boolean) => [hint ? `${id}-${name}-hint` : null, err(name) ? `${id}-${name}-error` : null].filter(Boolean).join(" ") || undefined;
  const errorText = (name: string, className?: string) =>
    err(name) ? (
      <p id={`${id}-${name}-error`} className={cn("text-sm font-medium text-danger-strong", className)}>
        {err(name)}
      </p>
    ) : null;

  return (
    <form
      action={formAction}
      data-failed={state && !state.ok ? "true" : undefined}
      onResetCapture={(event) => {
        if (event.currentTarget.dataset.failed === "true") keepFormValues(event);
      }}
      noValidate
      className="space-y-5"
      data-testid="help-form"
    >
      <FormErrorAlert state={state} title={labels.errors.title} />
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <fieldset role="radiogroup" aria-required="true" aria-invalid={err("kind") ? true : undefined} aria-describedby={err("kind") ? `${id}-kind-error` : undefined}>
        <legend className="mb-3 text-base font-semibold text-foreground">{labels.kindLegend}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {labels.kinds.map((k) => (
            <label
              key={k.value}
              className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border border-border bg-white px-4 py-3 text-base font-semibold text-foreground has-checked:border-danger-strong has-checked:bg-danger-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
            >
              <input type="radio" name="kind" value={k.value} required className="size-4 shrink-0 accent-danger-strong" />
              {k.label}
            </label>
          ))}
        </div>
        {errorText("kind", "mt-2")}
      </fieldset>

      <div className="space-y-1.5">
        <label htmlFor={`${id}-message`} className="block font-semibold text-foreground">
          {labels.message}
        </label>
        <p id={`${id}-message-hint`} className="text-sm text-muted-foreground">
          {labels.messageHint}
        </p>
        <textarea id={`${id}-message`} name="message" rows={3} maxLength={1000} aria-invalid={err("message") ? true : undefined} aria-describedby={described("message", true)} className={cn(FIELD, "py-2")} />
        {errorText("message")}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor={`${id}-contactPhone`} className="block font-semibold text-foreground">
            {labels.phone}
          </label>
          <input
            id={`${id}-contactPhone`}
            name="contactPhone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={24}
            required={labels.phoneRequired}
            aria-invalid={err("contactPhone") ? true : undefined}
            aria-describedby={described("contactPhone", true)}
            className={cn(FIELD, "h-12")}
          />
          <p id={`${id}-contactPhone-hint`} className="text-sm text-muted-foreground">
            {labels.phoneKnown ?? labels.phoneHint}
          </p>
          {errorText("contactPhone")}
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`${id}-whatsappPhone`} className="block font-semibold text-foreground">
            {labels.whatsapp}
          </label>
          <input
            id={`${id}-whatsappPhone`}
            name="whatsappPhone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={24}
            aria-invalid={err("whatsappPhone") ? true : undefined}
            aria-describedby={described("whatsappPhone", true)}
            className={cn(FIELD, "h-12")}
          />
          <p id={`${id}-whatsappPhone-hint`} className="text-sm text-muted-foreground">
            {labels.whatsappHint}
          </p>
          {errorText("whatsappPhone")}
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor={`${id}-countryCode`} className="block font-semibold text-foreground">
          {labels.country}
        </label>
        <select
          id={`${id}-countryCode`}
          name="countryCode"
          defaultValue={defaultCountry ?? ""}
          aria-invalid={err("countryCode") ? true : undefined}
          aria-describedby={described("countryCode", false)}
          className={cn(FIELD, "h-12 sm:max-w-sm")}
        >
          <option value="">{labels.countryChoose}</option>
          {countries.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        {errorText("countryCode")}
      </div>

      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-danger-strong px-6 text-lg font-semibold text-white hover:bg-danger-strong/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-75"
        data-testid="help-submit"
      >
        <Siren aria-hidden="true" className="size-5" />
        {pending ? labels.sending : labels.submit}
      </button>
    </form>
  );
}
