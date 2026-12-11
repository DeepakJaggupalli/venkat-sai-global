import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import type { StaffTaskRecurrence, StaffTaskStatus } from "@/db/schema/operations";
import { isTaskOverdue, snoozedText, STAFF_TASK_RECURRENCE_LABELS } from "@/modules/operations/task-rules";

type DueTask = { status: StaffTaskStatus; dueAt: Date | null; snoozeCount: number; recurrence: StaffTaskRecurrence };

/**
 * Due time of a task with text badges ("Overdue", "Snoozed 2 times", the repeat rule), so colour is never the only
 * signal. Shown in the viewer's zone.
 */
export function TaskDue({ task, now, zone }: { task: DueTask; now: Date; zone: string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {task.dueAt ? <DateText value={task.dueAt} mode="datetime" timeZone={zone} /> : <span className="text-muted-foreground">No due date</span>}
      {isTaskOverdue(task, now) ? (
        <StatusBadge tone="danger" size="sm">
          Overdue
        </StatusBadge>
      ) : null}
      {task.snoozeCount > 0 ? (
        <StatusBadge tone="neutral" size="sm">
          {snoozedText(task.snoozeCount)}
        </StatusBadge>
      ) : null}
      {task.recurrence !== "none" ? (
        <StatusBadge tone="info" size="sm">
          {STAFF_TASK_RECURRENCE_LABELS[task.recurrence]}
        </StatusBadge>
      ) : null}
    </span>
  );
}
