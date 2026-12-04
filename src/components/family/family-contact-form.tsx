"use client";

import { useRouter } from "next/navigation";
import { useActionState, useId, useRef } from "react";

import { FormErrorAlert, FormField, SubmitButton, fieldErrorsFor, useActionToast } from "@/components/shared/form";
import { keepFormValues, resetFormValues } from "@/components/shared/form/keep-values";
import { Input } from "@/components/ui/input";
import type { ActionResult, ActionState } from "@/lib/actions";
import { cn } from "@/lib/utils";

export type FamilyContactFormLabels = {
  title: string;
  required: string;
  name: string;
  relation: string;
  choose: string;
  phone: string;
  phoneHint: string;
  channel: string;
  channelHint: string;
  language: string;
  consentTitle: string;
  consent: string;
  consentCheck: string;
  submit: string;
  saving: string;
  errorTitle: string;
};

type Option = { value: string; label: string };
export type FamilyContactFormOptions = { relations: Option[]; channels: Option[]; languages: Option[] };

const SIZES = {
  // Workers often fill this in on a phone: large targets and 16px text (no zoom on focus).
  worker: { input: "h-12 text-base md:text-base", select: "h-12 text-base" },
  staff: { input: "", select: "h-8 text-sm" },
} as const;
const SELECT =
  "w-full rounded-lg border border-input bg-white px-3 text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

/**
 * Add a family contact: name, relation, phone with country code, WhatsApp or SMS, message language and the worker's
 * consent (its own checkbox with an inline error). Shared by the People Portal page, the check-in page and the staff
 * CV card; labels, options and hidden fields (the check-in code, the CV id) come from the server. What was typed is
 * kept after an error and cleared after a success.
 */
export function FamilyContactForm({
  action,
  hidden,
  labels,
  options,
  defaultLanguage = "en",
  variant = "worker",
  consentText,
  testId,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionResult>;
  hidden?: Record<string, string>;
  labels: FamilyContactFormLabels;
  options: FamilyContactFormOptions;
  defaultLanguage?: string;
  variant?: "worker" | "staff";
  /** Staff record the worker's consent: their own wording around the consent text. */
  consentText?: string;
  testId?: string;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction] = useActionState(action, null);
  useActionToast(state, {
    onSuccess: () => {
      resetFormValues(formRef.current);
      router.refresh();
    },
  });
  const size = SIZES[variant];
  const id = useId();
  const channelHintId = `${id}-channel-hint`;
  const consentId = `${id}-consent`;
  const consentTextId = `${id}-consent-text`;
  const consentErrorId = `${id}-consent-error`;
  const consentErrors = fieldErrorsFor(state, "consent");
  const consentInvalid = Boolean(consentErrors?.length);

  return (
    <form ref={formRef} action={formAction} onResetCapture={keepFormValues} noValidate aria-label={labels.title} className="space-y-4" data-testid={testId}>
      <p className="text-sm text-muted-foreground">{labels.required}</p>
      <FormErrorAlert state={state} title={labels.errorTitle} />
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={labels.name} name="name" required state={state}>
          <Input maxLength={80} autoComplete="off" className={size.input} />
        </FormField>
        <FormField label={labels.relation} name="relation" required state={state}>
          <select className={cn(SELECT, size.select)} defaultValue="">
            <option value="" disabled>
              {labels.choose}
            </option>
            {options.relations.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label={labels.phone} name="phone" required state={state} hint={labels.phoneHint}>
          <Input type="tel" inputMode="tel" autoComplete="off" dir="ltr" maxLength={24} className={size.input} />
        </FormField>
        <FormField label={labels.language} name="language" state={state}>
          <select className={cn(SELECT, size.select)} defaultValue={defaultLanguage}>
            {options.languages.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </FormField>
      </div>
      <fieldset aria-describedby={channelHintId} className="space-y-2">
        <legend className="text-sm font-medium text-foreground">{labels.channel}</legend>
        <div className="flex flex-wrap gap-3">
          {options.channels.map((o, i) => (
            <label key={o.value} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-border bg-white px-4 text-sm font-medium has-checked:border-teal has-checked:bg-teal-soft">
              <input type="radio" name="channel" value={o.value} defaultChecked={i === 0} className="size-4 accent-[var(--brand-teal)]" />
              {o.label}
            </label>
          ))}
        </div>
        <p id={channelHintId} className="text-xs text-muted-foreground">
          {labels.channelHint}
        </p>
      </fieldset>
      <fieldset data-field-name="consent" className={cn("space-y-3 rounded-xl border bg-surface-subtle p-4", consentInvalid ? "border-destructive" : "border-border")}>
        <legend className="px-1 text-sm font-semibold text-foreground">{labels.consentTitle}</legend>
        <p id={consentTextId} className="text-sm leading-relaxed text-foreground">
          {consentText ?? labels.consent}
        </p>
        <label htmlFor={consentId} className="flex min-h-11 cursor-pointer items-center gap-3">
          <input
            id={consentId}
            type="checkbox"
            name="consent"
            value="true"
            aria-required="true"
            aria-invalid={consentInvalid || undefined}
            aria-describedby={consentInvalid ? `${consentTextId} ${consentErrorId}` : consentTextId}
            className="size-6 shrink-0 rounded border-input accent-[var(--brand-navy)] focus-visible:outline-2 focus-visible:outline-offset-2"
            data-testid="family-consent"
          />
          <span className="text-base font-medium text-foreground">
            {labels.consentCheck}
            <span aria-hidden="true" className="text-danger-strong">
              {" "}
              *
            </span>
          </span>
        </label>
        {consentInvalid ? (
          <p id={consentErrorId} className="text-sm font-medium text-danger-strong">
            {consentErrors![0]}
          </p>
        ) : null}
      </fieldset>
      <SubmitButton pendingLabel={labels.saving} className={variant === "worker" ? "h-auto min-h-12 w-full rounded-full px-6 text-base font-semibold sm:w-auto" : undefined}>
        {labels.submit}
      </SubmitButton>
    </form>
  );
}
