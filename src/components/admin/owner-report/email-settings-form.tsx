"use client";

import { useActionState } from "react";

import { fieldErrorsFor, FormErrorAlert, SubmitButton, useActionToast } from "@/components/shared/form";
import { SectionCard } from "@/components/shared/section-card";
import { TONE_STYLES } from "@/components/shared/tones";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { saveEmailSettingsAction } from "@/modules/owner-report/actions";
import { MAX_EMAIL_RECIPIENTS } from "@/modules/owner-report/schemas";

type Option = { id: string; name: string; emailMasked: string | null };

type Props = {
  enabled: boolean;
  /** Ids chosen now (people who lost access are not in `options` and drop out on the next save). */
  chosen: string[];
  /** Active staff who can see the report. */
  options: Option[];
};

/**
 * The Monday email switch and who gets it (settings.manage). Not keyed or remounted after a save, so the action result
 * (the "Saved" toast) survives the revalidation; the uncontrolled fields already show what was saved.
 */
export function EmailSettingsForm({ enabled, chosen, options }: Props) {
  const [state, formAction] = useActionState(saveEmailSettingsAction, null);
  useActionToast(state);
  const errors = fieldErrorsFor(state, "userIds");
  const errorId = "owner-report-recipients-error";
  const lost = chosen.filter((id) => !options.some((o) => o.id === id)).length;

  return (
    <SectionCard title="Change the email" description={`Choose up to ${MAX_EMAIL_RECIPIENTS} people. Only staff who can see this report are listed.`}>
      <form action={formAction} className="space-y-5" data-testid="owner-report-email-form">
        <FormErrorAlert state={state} />
        <div className="flex items-center gap-3">
          <Switch id="owner-report-enabled" name="enabled" defaultChecked={enabled} data-testid="owner-report-enabled" />
          <Label htmlFor="owner-report-enabled">Email the weekly report every Monday</Label>
        </div>
        <fieldset aria-describedby={errors?.length ? errorId : undefined} className="space-y-2">
          <legend className="text-sm font-medium">Who gets it</legend>
          {options.length ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {options.map((o) => {
                const id = `owner-report-user-${o.id}`;
                return (
                  <li key={o.id} className="flex items-start gap-2">
                    <Checkbox id={id} name="userIds[]" value={o.id} defaultChecked={chosen.includes(o.id)} aria-invalid={errors?.length ? true : undefined} className="mt-0.5" />
                    <Label htmlFor={id} className="flex flex-col items-start gap-0 font-normal">
                      <span>{o.name}</span>
                      {o.emailMasked ? <span className="text-xs text-muted-foreground">{o.emailMasked}</span> : null}
                    </Label>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No active staff can see the report yet. Give someone a role with the dashboard permission first.</p>
          )}
          {errors?.length ? (
            <p id={errorId} className={cn("text-sm", TONE_STYLES.danger.text)}>
              {errors[0]}
            </p>
          ) : null}
          {lost ? (
            <p className="text-sm text-muted-foreground">
              {lost === 1 ? "1 person chosen earlier can no longer see the report and is" : `${lost} people chosen earlier can no longer see the report and are`} not listed. Saving removes
              them.
            </p>
          ) : null}
        </fieldset>
        <SubmitButton pendingLabel="Saving…" data-testid="owner-report-email-save">
          Save
        </SubmitButton>
      </form>
    </SectionCard>
  );
}
