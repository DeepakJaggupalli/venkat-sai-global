import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import type { SelectOption } from "@/components/shared/types";
import { EXPORT_SCHEDULE_NAME_MAX, type ExportScheduleRow } from "@/db/schema/export-schedules";
import { saveExportScheduleAction } from "@/modules/exports/actions";
import { exportSchedulePath, type ExportListDef } from "@/modules/exports/centre";
import { EXPORT_WEEKDAY_LABELS, exportHourLabel, KEEP_FILTER } from "@/modules/exports/schedule-schemas";

type Props = {
  def: ExportListDef;
  schedule?: ExportScheduleRow;
  /** Column options (empty while exports.columns is off). */
  columns: { id: string; label: string }[];
  csv: boolean;
  /** Saved filters, or for a list with a choice its values (`preset`). */
  savedFilters: { id: string; name: string; query: string; preset?: boolean }[];
  recipients: SelectOption[];
  maxRecipients: number;
};

const WEEKDAYS: SelectOption[] = Object.entries(EXPORT_WEEKDAY_LABELS).map(([value, label]) => ({ value, label }));
const HOURS: SelectOption[] = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: exportHourLabel(h) }));

/** New or edit form of a weekly export (saveExportScheduleAction). The list is fixed once the schedule exists. */
export function ScheduleForm({ def, schedule, columns, csv, savedFilters, recipients, maxRecipients }: Props) {
  // A list with a choice (which log, form, reference list or dataset) always names one: the one it has, else the first.
  const choice = def.choice;
  const filterOptions: SelectOption[] = [
    ...(schedule?.query && !choice ? [{ value: KEEP_FILTER, label: "Keep the filter it has now" }] : []),
    ...savedFilters.map((f) => ({ value: f.id, label: f.preset ? f.name : `Saved filter: ${f.name}` })),
  ];
  const filterField: AdminFieldSpec = choice
    ? {
        name: "filter",
        label: choice.label,
        kind: "select",
        required: true,
        options: filterOptions,
        defaultValue: (savedFilters.find((f) => f.query === schedule?.query) ?? savedFilters[0])?.id ?? null,
        hint: "Each one is its own file.",
      }
    : {
        name: "filter",
        label: "Rows",
        kind: "select",
        optional: true,
        allowClear: true,
        options: filterOptions,
        placeholder: "All rows",
        defaultValue: schedule?.query ? KEEP_FILTER : null,
        hint: "All rows, or one of your saved filters of this list.",
      };
  const fields: AdminFieldSpec[] = [
    { name: "name", label: "Name", required: true, defaultValue: schedule?.name ?? null, placeholder: "Monday CV list", hint: `Shown in the email and the notice. Up to ${EXPORT_SCHEDULE_NAME_MAX} characters.` },
    {
      name: "recipients",
      label: "Who gets it",
      kind: "multi",
      required: true,
      options: recipients,
      defaultValues: schedule?.recipientUserIds ?? [],
      hint: `Up to ${maxRecipients} people. Only active staff who can open this list are offered; each person's file follows their own permissions.`,
      wide: true,
    },
    { name: "weekday", label: "Day", kind: "select", required: true, options: WEEKDAYS, defaultValue: String(schedule?.weekday ?? 1) },
    { name: "hour", label: "Time (India)", kind: "select", required: true, options: HOURS, defaultValue: String(schedule?.hour ?? 8), hint: "The notice goes out within the hour." },
    ...(filterOptions.length ? [filterField] : []),
    ...(columns.length
      ? [
          {
            name: "columns",
            label: "Columns",
            kind: "multi",
            optional: true,
            options: columns.map((c) => ({ value: c.id, label: c.label })),
            defaultValues: schedule?.columns ?? [],
            hint: "Leave empty for every column.",
            wide: true,
          } satisfies AdminFieldSpec,
        ]
      : []),
    ...(csv
      ? [
          {
            name: "format",
            label: "File type",
            kind: "select",
            required: true,
            options: [
              { value: "xlsx", label: "Excel (.xlsx)" },
              { value: "csv", label: "CSV (.csv)" },
            ],
            defaultValue: schedule?.format ?? "xlsx",
          } satisfies AdminFieldSpec,
        ]
      : []),
    { name: "enabled", label: "Send it every week", kind: "checkbox", defaultValue: schedule?.enabled ?? true, hint: "Untick to pause it without deleting it." },
  ];

  return (
    <ActionForm
      action={saveExportScheduleAction}
      fields={fields}
      hidden={{ id: schedule?.id, listKey: def.key, format: csv ? undefined : "xlsx" }}
      columns={2}
      submitLabel={schedule ? "Save" : "Create weekly export"}
      successHref={schedule ? undefined : exportSchedulePath("{id}")}
      intro={<p className="text-sm text-muted-foreground">The email and notice hold a link only, never rows or names. The file is made when the person opens the link.</p>}
      testId="export-schedule-form"
    />
  );
}
