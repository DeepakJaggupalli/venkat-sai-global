"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";

import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OfficeWeeklyHoursSetting } from "@/config/settings";
import { saveWeeklyHoursAction } from "@/modules/office-hours/actions";
import { WEEKDAY_LABELS, WEEKDAYS, type Weekday } from "@/modules/office-hours/rules";

/**
 * The office week (settings.manage): per weekday Closed, or an opening and a closing time (24-hour, office time).
 * Saved as the office.weekly_hours setting by its own action. A day never saved starts open with empty times.
 */
export function WeeklyHoursForm({ weekly }: { weekly: OfficeWeeklyHoursSetting }) {
  const router = useRouter();
  const [state, formAction] = useActionState(saveWeeklyHoursAction, null);
  const [closed, setClosed] = useState<Record<Weekday, boolean>>(() => Object.fromEntries(WEEKDAYS.map((d) => [d, weekly[d] === null])) as Record<Weekday, boolean>);
  useActionToast(state, { onSuccess: () => router.refresh() });

  return (
    <form action={formAction} onResetCapture={keepFormValues} noValidate className="space-y-4" data-testid="office-weekly-form">
      <FormErrorAlert state={state} />
      <div className="divide-y divide-border rounded-xl border border-border">
        {WEEKDAYS.map((d) => {
          const hours = weekly[d];
          return (
            <fieldset key={d} className="grid gap-3 p-4 sm:grid-cols-[8rem_7rem_minmax(0,1fr)_minmax(0,1fr)] sm:items-start">
              <legend className="sr-only">{WEEKDAY_LABELS[d]}</legend>
              <p aria-hidden="true" className="pt-2 text-sm font-semibold text-foreground">
                {WEEKDAY_LABELS[d]}
              </p>
              <div className="flex items-center gap-2 pt-2">
                <Checkbox id={`${d}_closed`} name={`${d}_closed`} value="true" checked={closed[d]} onCheckedChange={(v) => setClosed((c) => ({ ...c, [d]: v === true }))} />
                <Label htmlFor={`${d}_closed`} className="font-normal">
                  Closed
                </Label>
              </div>
              <FormField label={`${WEEKDAY_LABELS[d]} opens`} name={`${d}_open`} state={state}>
                <Input type="time" defaultValue={hours?.open ?? ""} disabled={closed[d]} className="max-w-[10rem]" />
              </FormField>
              <FormField label={`${WEEKDAY_LABELS[d]} closes`} name={`${d}_close`} state={state}>
                <Input type="time" defaultValue={hours?.close ?? ""} disabled={closed[d]} className="max-w-[10rem]" />
              </FormField>
            </fieldset>
          );
        })}
      </div>
      <SubmitButton pendingLabel="Saving…">Save weekly hours</SubmitButton>
    </form>
  );
}
