"use client";

import { CircleCheck } from "lucide-react";
import { useActionState, useEffect, useId, useMemo, useRef } from "react";

import { formatLabel } from "@/components/messages/labels";
import { Honeypot, SUBMIT_PILL } from "@/components/public/forms/form-parts";
import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { FormErrorAlert, FormField, SubmitButton } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Locale } from "@/i18n/config";
import type { ActionState } from "@/lib/actions";
import { OFFER_COMMENT_MAX, OFFER_EMPLOYER_MAX, OFFER_NAME_MAX } from "@/modules/offer-check/rules";
import type { OfferAnswers, SendFormLabels, SendOfferCheckResult } from "@/modules/offer-check/types";

import { sendOfferCheckAction } from "@/app/(public)/check-my-offer/actions";

/** The server's answer in the page language: field names and known codes map to translations. */
function localize(state: ActionState<SendOfferCheckResult>, e: SendFormLabels["errors"]): ActionState<SendOfferCheckResult> {
  if (!state || state.ok) return state;
  const fe = state.fieldErrors ?? {};
  const byField: Record<string, string> = { answers: e.answers, phone: e.phone, consentToContact: e.consent, name: e.tooLong, employerName: e.tooLong, comment: e.tooLong, salaryAmount: e.salary, salaryCurrency: e.salary };
  const fieldErrors: Record<string, string[]> = {};
  for (const [name, message] of Object.entries(byField)) if (fe[name]?.length || (name === "answers" && Object.keys(fe).some((k) => k.startsWith("answers.")))) fieldErrors[name] = [message];
  const byCode: Record<string, string> = { rate_limited: e.rateLimited, feature_off: e.off, phone_required: e.phone };
  // Answers and salary are hidden fields with no inline error, so their message leads.
  const hidden = fieldErrors.answers?.[0] || fieldErrors.salaryAmount?.[0] || fieldErrors.salaryCurrency?.[0];
  const error = (state.code && byCode[state.code]) ?? (hidden || (Object.keys(fieldErrors).length ? e.title : e.generic));
  return { ok: false, error, fieldErrors, code: state.code };
}

/**
 * "Send to our office": the answers (hidden JSON), the converter's take-home amount when there is one, a phone number
 * (guests), optional name, employer and note, and an unticked consent box. Or share a short summary on WhatsApp
 * instead (the browser builds the link; nothing is stored by us).
 */
export function SendToOfficeForm({
  labels,
  locale,
  signedIn,
  answers,
  salary,
  summary,
}: {
  labels: SendFormLabels;
  locale: Locale;
  signedIn: boolean;
  answers: OfferAnswers;
  /** The converter's monthly take-home (decimal string) in its currency, when one is worked out. */
  salary: { amount: string; currency: string } | null;
  /** English WhatsApp summary (no contact details). */
  summary: string;
}) {
  const id = useId();
  const [raw, formAction] = useActionState(sendOfferCheckAction, null);
  // Same object until the result changes, so the error alert does not take focus again on a re-render.
  const state = useMemo(() => localize(raw, labels.errors), [raw, labels.errors]);
  const sentHeading = useRef<HTMLHeadingElement>(null);
  const sent = raw?.ok ? raw.data : null;

  useEffect(() => {
    if (sent) sentHeading.current?.focus();
  }, [sent]);

  if (sent) {
    return (
      <section id="offer-send" aria-labelledby="offer-send-done" className="space-y-3 rounded-2xl border border-success/40 bg-success-soft p-5 sm:p-8" role="status" data-testid="offer-sent">
        <h2 id="offer-send-done" ref={sentHeading} tabIndex={-1} className="flex items-start gap-2 font-heading text-xl font-semibold text-foreground outline-none">
          <CircleCheck aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-success-strong" />
          {labels.sentTitle}
        </h2>
        {sent.code ? (
          <p className="text-base text-foreground" data-testid="offer-sent-code">
            {formatLabel(sent.signedIn ? labels.sentAccount : labels.sent, { code: sent.code })}
          </p>
        ) : null}
      </section>
    );
  }

  const consentError = state && !state.ok ? state.fieldErrors?.consentToContact?.[0] : undefined;

  return (
    <section id="offer-send" aria-labelledby="offer-send-title" className="scroll-mt-24 space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-8">
      <h2 id="offer-send-title" className="font-heading text-xl font-semibold text-foreground sm:text-2xl">
        {labels.title}
      </h2>
      <p className="text-base leading-7 text-muted-foreground">{labels.intro}</p>
      <form
        action={formAction}
        // React commits the new state before it resets the form: keep what was typed after a failure.
        data-failed={state && !state.ok ? "true" : undefined}
        onResetCapture={(event) => {
          if (event.currentTarget.dataset.failed === "true") keepFormValues(event);
        }}
        noValidate
        className="relative space-y-4"
        data-testid="offer-send-form"
      >
        <FormErrorAlert state={state} title={labels.errors.title} />
        <Honeypot />
        <input type="hidden" name="answers:json" value={JSON.stringify(answers)} />
        <input type="hidden" name="locale" value={locale} />
        {salary ? (
          <>
            <input type="hidden" name="salaryAmount" value={salary.amount} />
            <input type="hidden" name="salaryCurrency" value={salary.currency} />
          </>
        ) : null}

        <FormField label={labels.phone} name="phone" required={!signedIn} optional={signedIn} labels={{ optional: labels.optional }} hint={signedIn ? labels.phoneAccount : labels.phoneHint} state={state}>
          <Input type="tel" inputMode="tel" autoComplete="tel" maxLength={24} className="h-12 text-base" data-testid="offer-send-phone" />
        </FormField>
        {signedIn ? null : (
          <FormField label={labels.name} name="name" optional labels={{ optional: labels.optional }} state={state}>
            <Input autoComplete="name" maxLength={OFFER_NAME_MAX} className="h-12 text-base" />
          </FormField>
        )}
        <FormField label={labels.employer} name="employerName" optional labels={{ optional: labels.optional }} state={state}>
          <Input autoComplete="off" maxLength={OFFER_EMPLOYER_MAX} className="h-12 text-base" />
        </FormField>
        <FormField label={labels.comment} name="comment" optional labels={{ optional: labels.optional }} hint={labels.commentHint} state={state}>
          <Textarea rows={3} maxLength={OFFER_COMMENT_MAX} className="text-base" />
        </FormField>
        {salary ? <p className="text-sm text-muted-foreground">{labels.includesSalary}</p> : null}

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
              data-testid="offer-send-consent"
            />
            <label htmlFor={`${id}-consent`} className="text-sm leading-relaxed text-foreground">
              {labels.consent}
            </label>
          </div>
          {consentError ? (
            <p id={`${id}-consent-error`} className="mt-2 text-sm font-medium text-danger-strong">
              {consentError}
            </p>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">{labels.minor}</p>
        <p className="text-sm text-muted-foreground">{labels.keepNote}</p>

        <SubmitButton pendingLabel={labels.sending} className={SUBMIT_PILL} data-testid="offer-send-submit">
          {labels.submit}
        </SubmitButton>
      </form>

      <div className="space-y-2 border-t border-border pt-4" data-testid="offer-share">
        <p className="text-base font-semibold text-foreground">{labels.whatsappInstead}</p>
        <p className="text-sm text-muted-foreground">{labels.whatsappHint}</p>
        <WhatsAppButton message={summary} label={labels.whatsappLabel} />
      </div>
    </section>
  );
}
