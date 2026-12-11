import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { PriorityBadge } from "@/components/admin/priority-badge";
import type { DataTableColumn } from "@/components/shared/data-table/types";
import { StatusBadge } from "@/components/shared/status-badge";
import { setStaffTaskStatusAction } from "@/modules/operations/admin-actions";
import { STAFF_TASK_STATUS_LABELS, STAFF_TASK_TRANSITIONS } from "@/modules/operations/constants";
import { staffRelatedHref } from "@/modules/operations/links";
import type { StaffTaskListItem } from "@/modules/operations/queries";
import { canEditTask, isOpenTask, type TaskViewer } from "@/modules/operations/task-rules";

import { SnoozeMenu, type SnoozeSettings } from "./snooze-menu";
import { TaskDue } from "./task-due";

const STATUS_TONE = { todo: "neutral", in_progress: "info", done: "success", cancelled: "neutral" } as const;
export const TRANSITION_LABEL = { todo: "Reopen", in_progress: "Start", done: "Mark done", cancelled: "Cancel" } as const;

/** Link to the record a task is linked to ("CV VSG-CV-000123"), or nothing for a task linked to nothing. */
export function RelatedLink({ task, className }: { task: Pick<StaffTaskListItem, "relatedType" | "relatedId" | "relatedLabel">; className?: string }) {
  if (!task.relatedType || !task.relatedId || !task.relatedLabel) return null;
  return (
    <Link href={staffRelatedHref(task.relatedType, task.relatedId)} className={className ?? "underline underline-offset-2"}>
      {task.relatedLabel}
    </Link>
  );
}

/** Status buttons (Start, Mark done, Reopen) and, for open tasks while snoozing is on, the Snooze menu. */
export function TaskRowActions({ task, snooze }: { task: StaffTaskListItem; snooze: SnoozeSettings | null }) {
  return (
    <span className="flex flex-wrap justify-end gap-1.5">
      {STAFF_TASK_TRANSITIONS[task.status]
        .filter((s) => s !== "cancelled")
        .map((s) => (
          <ActionButton key={s} action={setStaffTaskStatusAction.bind(null, { id: task.id, status: s })} variant={s === "done" ? "default" : "outline"}>
            {TRANSITION_LABEL[s]}
            <span className="sr-only">: {task.title}</span>
          </ActionButton>
        ))}
      {snooze && isOpenTask(task.status) ? <SnoozeMenu taskId={task.id} taskTitle={task.title} zone={snooze.zone} morningHour={snooze.morningHour} /> : null}
    </span>
  );
}

/**
 * Columns of the /admin/tasks table. Rows the viewer can only see (through a record they can open) get no buttons.
 * `snooze` is null while ops.staff_tasks is off.
 */
export function taskColumns({
  viewer,
  now,
  zone,
  taskHref,
  snooze,
  showAssignee,
}: {
  viewer: TaskViewer;
  now: Date;
  zone: string;
  taskHref: (id: string) => string;
  snooze: SnoozeSettings | null;
  showAssignee: boolean;
}): DataTableColumn<StaffTaskListItem>[] {
  return [
    {
      id: "title",
      header: "Task",
      primary: true,
      cell: (t) => (
        <div className="min-w-0">
          <Link href={taskHref(t.id)} className="font-medium text-foreground hover:underline">
            {t.title}
          </Link>
          {t.relatedLabel ? (
            <p className="text-xs text-muted-foreground">
              <RelatedLink task={t} />
            </p>
          ) : null}
        </div>
      ),
    },
    { id: "priority", header: "Priority", cell: (t) => <PriorityBadge priority={t.priority} /> },
    { id: "due", header: "Due", cell: (t) => <TaskDue task={t} now={now} zone={zone} /> },
    ...(showAssignee
      ? [{ id: "assignee", header: "Assignee", hideOnMobile: true, cell: (t: StaffTaskListItem) => t.assigneeName ?? <span className="text-muted-foreground">Not assigned</span> }]
      : []),
    {
      id: "status",
      header: "Status",
      cell: (t) => (
        <StatusBadge tone={STATUS_TONE[t.status]} size="sm">
          {STAFF_TASK_STATUS_LABELS[t.status]}
        </StatusBadge>
      ),
    },
    {
      id: "actions",
      header: <span className="sr-only">Actions</span>,
      mobileLabel: "Actions",
      align: "right",
      cell: (t) => (canEditTask(viewer, t) ? <TaskRowActions task={t} snooze={snooze} /> : <span className="text-xs text-muted-foreground">View only</span>),
    },
  ];
}
