"use client";

import { useActionState, useMemo, useState } from "react";

import { SUBMIT_PILL } from "@/components/public/forms/form-parts";
import { FormErrorAlert, FormField, SubmitButton } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { Input } from "@/components/ui/input";
import type { ActionState } from "@/lib/actions";
import { STAFF_CHECK_QUERY_MAX } from "@/modules/staff-check/rules";
import type { StaffCheckResult } from "@/modules/staff-check/types";

import { checkStaffAction } from "../actions";
import { CheckResult, type CheckResultLabels } from "./check-result";

export type CheckFormLabels = {
  label: string;
  hint: string;
  /** Shown after the hint while sourcing partners can be checked too (ops.partner_trust). */
  partnerHint?: string;
  submit: string;
  checking: string;
  privacy: string;
  result: CheckResultLabels;
  errors: { title: string; query: string; tooMany: string; off: string; generic: string };
};

/** The server's answer in the page language: known codes and the field map to translations. */
function localize(state: ActionState<StaffCheckResult>, e: CheckFormLabels["errors"]): ActionState<StaffCheckResult> {
  if (!state || state.ok) return state;
  const queryError = Boolean(state.fieldErrors?.query) || state.code === "invalid_query";
  const byCode: Record<string, string> = { rate_limited: e.tooMany, feature_off: e.off };
  const error = (state.code && byCode[state.code]) ?? (queryError ? e.query : e.generic);
  return { ok: false, error, fieldErrors: queryError ? { query: [e.query] } : {}, code: state.code };
}

/**
 * The public check: one field (phone number, email or staff ID card number), answered on the same page. Works
 * without JavaScript (Server Action form). What was typed is kept in memory for "Report this number", never stored.
 */
export function StaffCheckForm({ labels }: { labels: CheckFormLabels }) {
  const [raw, formAction] = useActionState(checkStaffAction, null);
  const [checked, setChecked] = useState("");
  // Same object until the result changes, so the error alert does not take focus again on a re-render.
  const state = useMemo(() => localize(raw, labels.errors), [raw, labels.errors]);

  return (
    <div className="space-y-5">
      <form
        action={formAction}
        onSubmit={(event) => setChecked(String(new FormData(event.currentTarget).get("query") ?? ""))}
        onResetCapture={keepFormValues}
        noValidate
        className="space-y-4"
        data-testid="staff-check-form"
      >
        <FormErrorAlert state={state} title={labels.errors.title} />
        <FormField label={labels.label} name="query" required state={state} hint={labels.partnerHint ? `${labels.hint} ${labels.partnerHint}` : labels.hint}>
          <Input autoComplete="off" spellCheck={false} autoCapitalize="none" maxLength={STAFF_CHECK_QUERY_MAX} className="h-12 text-base" />
        </FormField>
        <SubmitButton pendingLabel={labels.checking} className={SUBMIT_PILL}>
          {labels.submit}
        </SubmitButton>
        <p className="text-sm text-muted-foreground">{labels.privacy}</p>
      </form>
      <div aria-live="polite">{raw?.ok && raw.data ? <CheckResult result={raw.data} query={checked} labels={labels.result} /> : null}</div>
    </div>
  );
}
