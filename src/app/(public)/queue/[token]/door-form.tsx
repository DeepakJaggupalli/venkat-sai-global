"use client";

import { useActionState, useEffect, useRef } from "react";

import { Honeypot } from "@/components/public/forms/form-parts";
import { DOOR_ERROR_CODES, type DoorFormLabels } from "@/components/walkin-queue/labels";

import { takeDoorTokenAction } from "./actions";

const FIELDS = ["firstName", "phone", "consent"] as const;
type Field = (typeof FIELDS)[number];

const INPUT = "h-12 w-full rounded-xl border border-input bg-white px-3 text-base aria-invalid:border-danger";

/**
 * The door QR form (first name, mobile, consent), in the person's language. Server messages are replaced by the
 * translated ones: one per field, and one per error code for the form. On success the action opens the ticket page.
 */
export function DoorForm({ link, lang, labels }: { link: string; lang: string; labels: DoorFormLabels }) {
  const [state, action, pending] = useActionState(takeDoorTokenAction, null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const failed = state && !state.ok ? state : null;
  const fieldError = (name: Field) => (failed?.fieldErrors?.[name]?.length ? labels.fieldErrors[name] : undefined);
  const formError = failed && !FIELDS.some((f) => failed.fieldErrors?.[f]?.length) ? (labels.errors[DOOR_ERROR_CODES.find((c) => c === failed.code) ?? "generic"] ?? labels.errors.generic) : null;

  useEffect(() => {
    if (formError) alertRef.current?.focus();
  }, [state, formError]);

  const describedBy = (name: Field) => (fieldError(name) ? `door-${name}-error` : undefined);
  return (
    <form action={action} className="space-y-5" data-testid="door-form" noValidate>
      {formError ? (
        <p ref={alertRef} tabIndex={-1} role="alert" className="rounded-2xl bg-danger-soft p-4 font-semibold text-danger-strong" data-testid="door-error">
          {formError}
        </p>
      ) : null}
      <input type="hidden" name="link" value={link} />
      <input type="hidden" name="lang" value={lang} />
      <Honeypot />
      <div className="space-y-2">
        <label htmlFor="door-firstName" className="block font-semibold text-foreground">
          {labels.firstName}
        </label>
        <input id="door-firstName" name="firstName" autoComplete="given-name" maxLength={40} required aria-invalid={fieldError("firstName") ? true : undefined} aria-describedby={describedBy("firstName")} className={INPUT} />
        {fieldError("firstName") ? (
          <p id="door-firstName-error" className="text-sm font-medium text-danger-strong">
            {fieldError("firstName")}
          </p>
        ) : null}
      </div>
      <div className="space-y-2">
        <label htmlFor="door-phone" className="block font-semibold text-foreground">
          {labels.phone}
        </label>
        <input
          id="door-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={20}
          required
          aria-invalid={fieldError("phone") ? true : undefined}
          aria-describedby={["door-phone-hint", describedBy("phone")].filter(Boolean).join(" ")}
          className={INPUT}
        />
        <p id="door-phone-hint" className="text-sm text-muted-foreground">
          {labels.phoneHint}
        </p>
        {fieldError("phone") ? (
          <p id="door-phone-error" className="text-sm font-medium text-danger-strong">
            {fieldError("phone")}
          </p>
        ) : null}
      </div>
      <div className="space-y-2">
        <label className="flex cursor-pointer items-start gap-3 text-foreground">
          <input type="checkbox" name="consent" value="true" required aria-invalid={fieldError("consent") ? true : undefined} aria-describedby={describedBy("consent")} className="mt-0.5 size-5 shrink-0 accent-[var(--brand-navy)]" />
          <span>{labels.consent}</span>
        </label>
        {fieldError("consent") ? (
          <p id="door-consent-error" className="text-sm font-medium text-danger-strong">
            {fieldError("consent")}
          </p>
        ) : null}
      </div>
      <button
        type="submit"
        aria-disabled={pending || undefined}
        onClick={(e) => {
          if (pending) e.preventDefault();
        }}
        className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-foreground px-6 text-base font-semibold text-white hover:bg-foreground/90 aria-disabled:opacity-70"
        data-testid="door-submit"
      >
        {pending ? labels.sending : labels.submit}
      </button>
    </form>
  );
}
