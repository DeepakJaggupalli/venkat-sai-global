import { ActionForm } from "@/components/admin/action-form";
import { AssignSelect } from "@/components/admin/assign-select";
import { PriorityBadge } from "@/components/admin/priority-badge";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import type { SelectOption } from "@/components/shared/types";
import { assignStaffTaskAction, updateStaffTaskAction } from "@/modules/operations/admin-actions";
import { STAFF_TASK_STATUS_LABELS } from "@/modules/operations/constants";
import type { StaffTaskListItem } from "@/modules/operations/queries";
import { canEditTask, snoozedText, STAFF_TASK_RECURRENCE_LABELS, type TaskViewer } from "@/modules/operations/task-rules";

import type { SnoozeSettings } from "./snooze-menu";
import { RelatedLink, TaskRowActions } from "./task-columns";
import { TaskDue } from "./task-due";
import { taskFormFields } from "./task-fields";

/**
 * The task opened from a list (?task=<id>): edit form, assignee and status buttons for people who may change it,
 * details only for people who see it through the linked record. Snooze and Repeat are shown only while
 * ops.staff_tasks is on (`repeatsOn`).
 */
export function TaskDetail({
  task,
  viewer,
  staff,
  now,
  zone,
  repeatsOn,
  snooze,
  closeHref,
}: {
  task: StaffTaskListItem;
  viewer: TaskViewer;
  staff: SelectOption[];
  now: Date;
  zone: string;
  repeatsOn: boolean;
  snooze: SnoozeSettings | null;
  closeHref: string;
}) {
  const editable = canEditTask(viewer, task);
  const facts = [
    { label: "Status", value: <StatusBadge tone="neutral" size="sm">{STAFF_TASK_STATUS_LABELS[task.status]}</StatusBadge> },
    { label: "Due", value: <TaskDue task={task} now={now} zone={zone} /> },
    { label: "Priority", value: <PriorityBadge priority={task.priority} /> },
    // People who may change the task see the assignee in the "Assigned to" picker below instead.
    ...(editable ? [] : [{ label: "Assigned to", value: task.assigneeName ?? "Not assigned" }]),
    { label: "Repeats", value: STAFF_TASK_RECURRENCE_LABELS[task.recurrence] + (task.recurrence !== "none" && !repeatsOn ? " (repeats are switched off, so no next task is made)" : "") },
    ...(task.snoozeCount > 0 && task.firstDueAt
      ? [{ label: "Snoozed", value: <span>{snoozedText(task.snoozeCount)}, first due <DateText value={task.firstDueAt} mode="datetime" timeZone={zone} /></span> }]
      : []),
    ...(task.relatedLabel ? [{ label: "About", value: <RelatedLink task={task} className="text-teal-strong underline underline-offset-4" /> }] : []),
    ...(task.description && !editable ? [{ label: "Details", value: <span className="whitespace-pre-line">{task.description}</span> }] : []),
  ];

  return (
    <SectionCard title={task.title} description={`Created by ${task.createdByName ?? "a former staff member"}`} action={{ label: "Close", href: closeHref, variant: "ghost" }} id="task-detail">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {editable ? (
          <ActionForm
            key={`${task.id}:${task.updatedAt.getTime()}`}
            action={updateStaffTaskAction}
            hidden={{ id: task.id }}
            columns={2}
            fields={taskFormFields({ staff, defaults: task, repeatsOn, assignee: false })}
            submitLabel="Save task"
          />
        ) : (
          <p className="text-sm text-muted-foreground">You can see this task because you can open the record it is about. Only the person who created it, the person it is assigned to and team leads can change it.</p>
        )}
        <div className="space-y-4">
          <KeyValueList items={facts} />
          {editable ? (
            <>
              <AssignSelect action={assignStaffTaskAction} recordId={task.id} options={staff} current={task.assignedToUserId} />
              <TaskRowActions task={task} snooze={snooze} />
            </>
          ) : null}
        </div>
      </div>
    </SectionCard>
  );
}
