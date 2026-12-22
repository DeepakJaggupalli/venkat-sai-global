"use client";

import { CircleAlert, CircleCheck } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useId, useMemo, useRef } from "react";

import { Honeypot, SUBMIT_PILL } from "@/components/public/forms/form-parts";
import { FormErrorAlert, FormField, SubmitButton } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import type { SelectOption } from "@/components/shared/types";
import { Input } from "@/components/ui/input";
import { CAMPUS_SIGNUP_COURSE_MAX, CAMPUS_SIGNUP_NAME_MAX } from "@/db/schema/campus-drive-requests";
import type { Locale } from "@/i18n/config";
import type { ActionResult, ActionState } from "@/lib/actions";
import type { SignupFormLabels, SignupResult } from "@/modules/campus-drives/types";

const SELECT =
  "h-12 w-full rounded-lg border border-input bg-white px-3 text-base text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";
const BOX = "mt-0.5 size-5 shrink-0 rounded border-input accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2";

const FIELDS = ["fullName", "phone", "jobCategoryId", "consentToContact"] as const;

/** The server's answer in the page language: field names and known codes map to translations. */
function localize(state: ActionState<SignupResult>, e: SignupFormLabels["errors"]): ActionState<SignupResult> {
  if (!state || state.ok) return state;
  const byField: Record<(typeof FIELDS)[number], string> = { fullName: e.fullName, phone: e.phone, jobCategoryId: e.trade, consentToContact: e.consent };
  const fieldErrors: Record<string, string[]> = {};
  for (const field of FIELDS) if (state.fieldErrors?.[field]?.length) fieldErrors[field] = [byField[field]];
  if (state.fieldErrors?.tradeOther?.length) fieldErrors.jobCategoryId = [e.trade];
  const byCode: Record<string, string> = { rate_limited: e.rateLimited, feature_off: e.off, closed: e.closed, invalid: e.closed, full: e.full };
  const error = (state.code && byCode[state.code]) ?? (Object.keys(fieldErrors).length ? e.title : e.generic);
  return { ok: false, error, fieldErrors, code: state.code };
}

function Tick({ name, label, error, required, children }: { name: string; label: string; error?: string; required?: boolean; children?: React.ReactNode }) {
  const id = useId();
  return (
    <div data-field-name={name}>
      <div className="flex items-start gap-3">
        <input
          id={id}
          type="checkbox"
          name={name}
          value="true"
          aria-required={required ? true : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={BOX}
          data-testid={`drive-${name}`}
        />
        <label htmlFor={id} className="text-sm leading-relaxed text-foreground">
          {label}
          {required ? (
            <span aria-hidden="true" className="text-danger-strong">
              {" "}
              *
            </span>
          ) : null}
          {children}
        </label>
      </div>
      {error ? (
        <p id={`${id}-error`} className="mt-2 text-sm font-medium text-danger-strong">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Student sign-up for a campus drive: name, mobile number, trade (list or typed), course and year, "18 or older"
 * (required; without it nothing is stored and a polite stop message shows), consent to be contacted (required) and
 * "my result may be shared with my institute" (optional).
 */
export function DriveSignupForm({
  action,
  token,
  labels,
  locale,
  trades,
}: {
  /** The public sign-up Server Action (passed by the page). */
  action: (prev: ActionState<SignupResult>, formData: FormData) => Promise<ActionResult<SignupResult>>;
  token: string;
  labels: SignupFormLabels;
  locale: Locale;
  trades: SelectOption[];
}) {
  const id = useId();
  const [raw, formAction] = useActionState(action, null);
  const state = useMemo(() => localize(raw, labels.errors), [raw, labels.errors]);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const result = raw?.ok ? raw.data : null;

  useEffect(() => {
    if (result) resultHeading.current?.focus();
  }, [result]);

  if (result?.kind === "minor") {
    return (
      <section aria-labelledby={`${id}-minor`} className="space-y-3 rounded-3xl border border-warning/40 bg-warning-soft p-6 sm:p-8" role="status" data-testid="drive-minor">
        <h2 id={`${id}-minor`} ref={resultHeading} tabIndex={-1} className="flex items-start gap-2 font-heading text-xl font-semibold text-foreground outline-none">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-warning-strong" />
          {labels.minor.title}
        </h2>
        <p className="text-base text-foreground">{labels.minor.text}</p>
      </section>
    );
  }

  if (result) {
    return (
      <section aria-labelledby={`${id}-done`} className="space-y-3 rounded-3xl border border-success/40 bg-success-soft p-6 sm:p-8" role="status" data-testid="drive-signed-up">
        <h2 id={`${id}-done`} ref={resultHeading} tabIndex={-1} className="flex items-start gap-2 font-heading text-xl font-semibold text-foreground outline-none">
          <CircleCheck aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-success-strong" />
          {labels.done.title}
        </h2>
        <p className="text-base text-foreground">{result.kind === "updated" ? labels.done.updated : labels.done.text}</p>
      </section>
    );
  }

  const fieldError = (name: (typeof FIELDS)[number]) => (state && !state.ok ? state.fieldErrors?.[name]?.[0] : undefined);
  const optional = { optional: labels.optional };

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
        data-testid="drive-signup-form"
      >
        <FormErrorAlert state={state} title={labels.errors.title} />
        <Honeypot />
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="locale" value={locale} />

        <FormField label={labels.fullName} name="fullName" required state={state}>
          <Input autoComplete="name" maxLength={CAMPUS_SIGNUP_NAME_MAX} className="h-12 text-base" />
        </FormField>
        <FormField label={labels.phone} name="phone" required hint={labels.phoneHint} state={state}>
          <Input type="tel" inputMode="tel" autoComplete="tel" maxLength={24} className="h-12 text-base" />
        </FormField>
        <FormField label={labels.trade} name="jobCategoryId" state={state}>
          <select className={SELECT} defaultValue="">
            <option value="">{labels.tradeChoose}</option>
            {trades.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label={labels.tradeOther} name="tradeOther" optional labels={optional} hint={labels.tradeOtherHint} state={state}>
          <Input maxLength={120} className="h-12 text-base" />
        </FormField>
        <FormField label={labels.course} name="course" optional labels={optional} hint={labels.courseHint} state={state}>
          <Input maxLength={CAMPUS_SIGNUP_COURSE_MAX} className="h-12 text-base" />
        </FormField>

        <div className="space-y-4">
          <Tick name="adultConfirmed" label={labels.adult} required />
          <Tick name="consentToContact" label={labels.consent} required error={fieldError("consentToContact")}>
            {" "}
            <Link href="/legal/privacy-policy" className="font-medium text-teal-strong underline underline-offset-4">
              {labels.privacy}
            </Link>
          </Tick>
          <div>
            <Tick name="shareResultWithInstitution" label={labels.share} />
            <p className="mt-1 pl-8 text-xs leading-relaxed text-muted-foreground">{labels.shareHint}</p>
          </div>
        </div>

        <SubmitButton pendingLabel={labels.sending} className={SUBMIT_PILL} data-testid="drive-submit">
          {labels.submit}
        </SubmitButton>
      </form>
    </section>
  );
}
