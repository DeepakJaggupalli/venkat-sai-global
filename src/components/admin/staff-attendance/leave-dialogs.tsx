import { CalendarPlus } from "lucide-react";

import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import { Button } from "@/components/ui/button";
import { STAFF_LEAVE_KINDS, STAFF_LEAVE_PARTS, STAFF_LEAVE_REASON_MAX, type StaffLeavePart } from "@/db/schema/staff-attendance";
import { decideLeaveAction, requestLeaveAction } from "@/modules/staff-attendance/actions";
import { STAFF_LEAVE_KIND_LABELS, STAFF_LEAVE_PART_LABELS } from "@/modules/staff-attendance/labels";
import { leaveDatesText } from "@/modules/staff-attendance/rules";
import { DECISION_NOTE_MAX } from "@/modules/staff-attendance/schemas";

/** Ask for leave: kind, first and last day, full days or half a day, reason (private to the person and managers). */
export function RequestLeaveDialog({ today, maxDays, noticeLine }: { today: string; maxDays: number; noticeLine: string | null }) {
  const fields: AdminFieldSpec[] = [
    { name: "kind", label: "Kind of leave", kind: "select", required: true, options: STAFF_LEAVE_KINDS.map((k) => ({ value: k, label: STAFF_LEAVE_KIND_LABELS[k] })) },
    { name: "fromDate", label: "First day", kind: "date", required: true, defaultValue: today, hint: noticeLine ?? undefined },
    { name: "toDate", label: "Last day", kind: "date", optional: true, hint: "Leave blank for one day." },
    {
      name: "part",
      label: "Full days or half a day",
      kind: "select",
      required: true,
      defaultValue: "full",
      options: STAFF_LEAVE_PARTS.map((p) => ({ value: p, label: STAFF_LEAVE_PART_LABELS[p] })),
      hint: "Half a day is for a single day.",
    },
    { name: "reason", label: "Reason", kind: "textarea", optional: true, rows: 3, hint: `Up to ${STAFF_LEAVE_REASON_MAX} characters. Seen only by you and managers.` },
  ];
  return (
    <ActionDialog
      title="Ask for leave"
      description={`Working days are counted from the office hours and closed days. One request can ask for up to ${maxDays} working ${maxDays === 1 ? "day" : "days"}.`}
      trigger={
        <Button data-testid="ask-leave">
          <CalendarPlus aria-hidden="true" />
          Ask for leave
        </Button>
      }
    >
      <ActionForm action={requestLeaveAction} fields={fields} submitLabel="Send request" pendingLabel="Sending…" resetOnSuccess />
    </ActionDialog>
  );
}

/** Approve or decline one request, with an optional note to the person. */
export function DecideLeaveDialog({ request }: { request: { id: string; name: string; fromDate: string; toDate: string; part: StaffLeavePart } }) {
  const fields: AdminFieldSpec[] = [
    {
      name: "decision",
      label: "Decision",
      kind: "select",
      required: true,
      options: [
        { value: "approve", label: "Approve" },
        { value: "decline", label: "Decline" },
      ],
    },
    { name: "note", label: "Note to the staff member", kind: "textarea", optional: true, rows: 3, hint: `Up to ${DECISION_NOTE_MAX} characters. Sent with the decision.` },
  ];
  return (
    <ActionDialog
      title={`Leave for ${request.name}`}
      description={leaveDatesText(request)}
      trigger={
        <Button size="sm" variant="outline">
          Decide<span className="sr-only"> on leave for {request.name}</span>
        </Button>
      }
    >
      <ActionForm action={decideLeaveAction} fields={fields} hidden={{ id: request.id }} submitLabel="Save decision" />
    </ActionDialog>
  );
}
