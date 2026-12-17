"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";

import { useCloseActionDialog } from "@/components/admin/action-dialog";
import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { OFFICE_HOLIDAY_NAME_MAX, OFFICE_HOLIDAY_NOTE_MAX, type OfficeHolidayKind } from "@/db/schema/office-hours";
import { saveHolidayAction } from "@/modules/office-hours/actions";

export type HolidayFormValues = { id: string; day: string; name: string; kind: OfficeHolidayKind; opensAt: string | null; closesAt: string | null; note: string | null };

const KIND_OPTIONS: { value: OfficeHolidayKind; label: string }[] = [
  { value: "closed", label: "Closed all day" },
  { value: "special_hours", label: "Open, but at special hours" },
];

const FIELD_LABELS = { day: "Date", name: "Name", kind: "What happens", opensAt: "Opens at", closesAt: "Closes at", note: "Note" };

/** Add or change one closed day or special-hours day (settings.manage), inside an ActionDialog. */
export function HolidayForm({ holiday }: { holiday?: HolidayFormValues }) {
  const router = useRouter();
  const closeDialog = useCloseActionDialog();
  const [state, formAction] = useActionState(saveHolidayAction, null);
  const [kind, setKind] = useState<OfficeHolidayKind>(holiday?.kind ?? "closed");
  useActionToast(state, {
    onSuccess: () => {
      closeDialog?.();
      router.refresh();
    },
  });

  return (
    <form action={formAction} onResetCapture={keepFormValues} noValidate className="space-y-4" data-testid="office-holiday-form">
      <FormErrorAlert state={state} fieldLabels={FIELD_LABELS} />
      {holiday ? <input type="hidden" name="id" value={holiday.id} /> : null}
      <FormField label="Date" name="day" required state={state} hint="The date in office time.">
        <Input type="date" defaultValue={holiday?.day ?? ""} className="max-w-[12rem]" />
      </FormField>
      <FormField label="Name" name="name" required state={state} hint="Shown on the contact page, for example Sankranti or Office maintenance. No personal details.">
        <Input defaultValue={holiday?.name ?? ""} maxLength={OFFICE_HOLIDAY_NAME_MAX} autoComplete="off" />
      </FormField>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-foreground">What happens</legend>
        {KIND_OPTIONS.map((option) => (
          <label key={option.value} className="flex items-center gap-2 text-sm text-foreground">
            <input type="radio" name="kind" value={option.value} checked={kind === option.value} onChange={() => setKind(option.value)} className="size-4 accent-foreground" />
            {option.label}
          </label>
        ))}
      </fieldset>
      {kind === "special_hours" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Opens at" name="opensAt" required state={state} hint="24-hour clock, office time.">
            <Input type="time" defaultValue={holiday?.opensAt ?? ""} className="max-w-[10rem]" />
          </FormField>
          <FormField label="Closes at" name="closesAt" required state={state} hint="24-hour clock, office time.">
            <Input type="time" defaultValue={holiday?.closesAt ?? ""} className="max-w-[10rem]" />
          </FormField>
        </div>
      ) : null}
      <FormField label="Note" name="note" optional state={state} hint={`Optional public line, up to ${OFFICE_HOLIDAY_NOTE_MAX} characters, for example: WhatsApp messages are answered the next working day.`}>
        <Textarea defaultValue={holiday?.note ?? ""} maxLength={OFFICE_HOLIDAY_NOTE_MAX} rows={2} />
      </FormField>
      <SubmitButton pendingLabel="Saving…">{holiday ? "Save date" : "Add date"}</SubmitButton>
    </form>
  );
}
