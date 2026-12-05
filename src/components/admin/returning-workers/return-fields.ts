import type { AdminFieldSpec } from "@/components/admin/action-form";
import type { SelectOption } from "@/components/shared/types";
import { CV_SUBMISSION_STATUS_LABELS } from "@/modules/operations/cv-submission-schemas";
import { MAX_COUNTRIES, MAX_TRADES, STAFF_OUTCOME_LABELS, STAFF_OUTCOME_VALUES } from "@/modules/returning-workers/rules";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { WorkerReturnStatus } from "@/db/schema/worker-returns";

/**
 * Field specs for the staff forms (the CV page card and the list's dialogs share them). Admin copy is English. The
 * server checks every date range again; the hints say what is accepted.
 */

export type ReturnFieldValues = {
  status: WorkerReturnStatus | null;
  availableFrom: string | null;
  returnedOn: string | null;
  contractEndsOn: string | null;
  countryCodes: string[];
  trades: string[];
  staffNote: string | null;
};

export function returnFields(values: ReturnFieldValues, countries: SelectOption[]): AdminFieldSpec[] {
  const open = values.status === "available" || values.status === "abroad";
  return [
    {
      name: "situation",
      label: "Where is the worker now?",
      kind: "select",
      required: true,
      options: [
        { value: "back", label: "Back and looking for work" },
        { value: "abroad", label: "Still abroad: contract end known" },
      ],
      defaultValue: open ? (values.status === "available" ? "back" : "abroad") : null,
      wide: true,
    },
    { name: "availableFrom", label: "Can start from", kind: "date", hint: "Needed when back: from 30 days ago to a year ahead.", defaultValue: values.availableFrom },
    { name: "returnedOn", label: "Came back on", kind: "date", optional: true, defaultValue: values.returnedOn },
    {
      name: "contractEndsOn",
      label: "Contract ends on",
      kind: "date",
      hint: "Needed when abroad. Only a date the worker or the employer gave you: never estimate it.",
      defaultValue: values.contractEndsOn,
      wide: true,
    },
    { name: "countryCodes", label: "Countries they want", kind: "multi", options: countries, defaultValues: values.countryCodes, hint: `Up to ${MAX_COUNTRIES}. Leave empty for any country.`, wide: true },
    { name: "trades", label: "Trades they want", kind: "tags", max: MAX_TRADES, defaultValues: values.trades, hint: `1 to ${MAX_TRADES} trades. Press Enter after each.`, wide: true },
    { name: "staffNote", label: "Staff note", kind: "textarea", optional: true, rows: 2, defaultValue: values.staffNote, hint: "Only staff see this. Never shown to the worker or employers." },
  ];
}

export function closeFields(newer: { id: string; code: string; status: CvSubmissionStatus }[]): AdminFieldSpec[] {
  return [
    { name: "outcome", label: "What happened", kind: "select", required: true, options: STAFF_OUTCOME_VALUES.map((value) => ({ value, label: STAFF_OUTCOME_LABELS[value] })) },
    ...(newer.length
      ? [
          {
            name: "newCvSubmissionId",
            label: "New application (redeployed only)",
            kind: "select" as const,
            optional: true,
            allowClear: true,
            options: newer.map((n) => ({ value: n.id, label: `${n.code} · ${CV_SUBMISSION_STATUS_LABELS[n.status]}` })),
            hint: "Later applications with the same mobile number.",
          },
        ]
      : []),
    { name: "note", label: "Staff note", kind: "textarea", optional: true, rows: 2, hint: "Replaces the staff note when you write one. Only staff see it." },
  ];
}
