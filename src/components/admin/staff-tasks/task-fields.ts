import type { AdminFieldSpec } from "@/components/admin/action-form";
import { PRIORITY_OPTIONS } from "@/components/admin/priority-badge";
import type { SelectOption } from "@/components/shared/types";
import type { StaffTaskPriority, StaffTaskRecurrence } from "@/db/schema/operations";
import { STAFF_TASK_RECURRENCE_LABELS, STAFF_TASK_RECURRENCE_VALUES } from "@/modules/operations/task-rules";

export const TASK_TITLE_HINT = "Use the CV or requirement code. Do not write phone numbers, passport numbers or health details.";

export const RECURRENCE_OPTIONS: SelectOption[] = STAFF_TASK_RECURRENCE_VALUES.map((value) => ({ value, label: STAFF_TASK_RECURRENCE_LABELS[value] }));

export type TaskFieldDefaults = {
  title?: string;
  description?: string | null;
  priority?: StaffTaskPriority;
  dueAt?: Date | null;
  assignedToUserId?: string | null;
  recurrence?: StaffTaskRecurrence;
};

/**
 * The task form (new task dialog, record card "More options", detail panel), so the three cannot drift. The Repeat
 * field is shown only while repeats are switched on; `assignee: false` leaves out "Assign to" (the detail panel has
 * its own assign control).
 */
export function taskFormFields({
  staff,
  defaults = {},
  repeatsOn,
  assignee = true,
}: {
  staff: SelectOption[];
  defaults?: TaskFieldDefaults;
  repeatsOn: boolean;
  assignee?: boolean;
}): AdminFieldSpec[] {
  const fields: AdminFieldSpec[] = [
    { name: "title", label: "Task", required: true, defaultValue: defaults.title ?? null, hint: TASK_TITLE_HINT, wide: true },
    { name: "description", label: "Details", kind: "textarea", optional: true, defaultValue: defaults.description ?? null },
    { name: "priority", label: "Priority", kind: "select", options: PRIORITY_OPTIONS, defaultValue: defaults.priority ?? "normal" },
    { name: "dueAt", label: "Due", kind: "datetime-local", optional: true, defaultValue: defaults.dueAt?.toISOString() ?? null },
  ];
  if (assignee) {
    fields.push({ name: "assignedToUserId", label: "Assign to", kind: "search-select", options: staff, defaultValue: defaults.assignedToUserId ?? null, allowClear: true });
  }
  if (repeatsOn) {
    fields.push({
      name: "recurrence",
      label: "Repeat",
      kind: "select",
      options: RECURRENCE_OPTIONS,
      defaultValue: defaults.recurrence ?? "none",
      hint: "The next task is made when this one is marked done. A repeating task needs a due date and time.",
    });
  }
  return fields;
}
