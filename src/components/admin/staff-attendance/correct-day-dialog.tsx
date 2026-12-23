import { PencilLine } from "lucide-react";

import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import type { SelectOption } from "@/components/shared/types";
import { Button } from "@/components/ui/button";
import { correctDayAction } from "@/modules/staff-attendance/actions";
import { CORRECTION_REASON_MAX } from "@/modules/staff-attendance/schemas";

const TIME_HINT = "24-hour time in the office time zone, for example 09:30. Leave blank for none.";

/**
 * Managers (tasks.team) set one person's check in and check out for a day, with a reason (kept with the day and
 * audited). With `person` the dialog is for that person and day; without it the manager chooses both.
 */
export function CorrectDayDialog({
  person,
  staff,
  today,
  defaults,
}: {
  person?: { userId: string; name: string; day: string };
  staff?: SelectOption[];
  today: string;
  defaults?: { checkIn: string; checkOut: string };
}) {
  const fields: AdminFieldSpec[] = [
    ...(person
      ? []
      : [
          { name: "userId", label: "Staff member", kind: "search-select" as const, options: staff ?? [], required: true },
          { name: "day", label: "Day", kind: "date" as const, required: true, defaultValue: today, hint: "Today or an earlier day." },
        ]),
    { name: "checkIn", label: "Checked in at", placeholder: "09:30", hint: TIME_HINT, defaultValue: defaults?.checkIn ?? "" },
    { name: "checkOut", label: "Checked out at", placeholder: "18:00", hint: TIME_HINT, defaultValue: defaults?.checkOut ?? "" },
    { name: "reason", label: "Why is the day corrected?", kind: "textarea", required: true, rows: 2, hint: `Up to ${CORRECTION_REASON_MAX} characters. Seen by managers only.` },
  ];
  return (
    <ActionDialog
      title={person ? `Correct ${person.name}'s day` : "Correct a day"}
      description="Your name, the time and the reason are kept with the day."
      trigger={
        person ? (
          <Button size="sm" variant="ghost">
            <PencilLine aria-hidden="true" />
            Correct<span className="sr-only"> {person.name}&apos;s day</span>
          </Button>
        ) : (
          <Button variant="outline">
            <PencilLine aria-hidden="true" />
            Correct a day
          </Button>
        )
      }
    >
      <ActionForm action={correctDayAction} fields={fields} hidden={person ? { userId: person.userId, day: person.day } : undefined} submitLabel="Save correction" resetOnSuccess />
    </ActionDialog>
  );
}
