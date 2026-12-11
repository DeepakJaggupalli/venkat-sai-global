import Link from "next/link";
import { ListTodo } from "lucide-react";

import { ActionButton } from "@/components/admin/action-button";
import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import { PriorityBadge } from "@/components/admin/priority-badge";
import { SectionCard } from "@/components/shared/section-card";
import type { SelectOption } from "@/components/shared/types";
import { Button } from "@/components/ui/button";
import { createStaffTaskAction, quickFollowUpAction } from "@/modules/operations/admin-actions";
import { staffRecordTasksHref, staffTaskHref } from "@/modules/operations/links";
import type { StaffTaskListItem } from "@/modules/operations/queries";
import { QUICK_FOLLOW_UP_LABELS, QUICK_FOLLOW_UP_VALUES, type RecordTaskType } from "@/modules/operations/task-rules";

import { TaskDue } from "./task-due";
import { taskFormFields } from "./task-fields";

export type RecordTasksViewProps = {
  relatedType: RecordTaskType;
  relatedId: string;
  items: StaffTaskListItem[];
  /** Open tasks on the record (the card lists at most RECORD_CARD_LIMIT). */
  total: number;
  staff: SelectOption[];
  viewerId: string;
  now: Date;
  zone: string;
};

/**
 * "Tasks and follow-ups" card body for a record page: its open tasks (soonest first), one-click follow-ups for the
 * viewer (Tomorrow, In 3 days, Next week, at the morning hour) and "More options" with the full task form.
 */
export function RecordTasksView({ relatedType, relatedId, items, total, staff, viewerId, now, zone }: RecordTasksViewProps) {
  const seeAll = staffRecordTasksHref(relatedType, relatedId);
  return (
    <SectionCard
      title="Tasks and follow-ups"
      description="Reminders for the team about this record. Only staff see them."
      action={total ? { label: total > items.length ? `See all ${total}` : "See all", href: seeAll, variant: "ghost" } : undefined}
      id="record-tasks"
    >
      <div className="space-y-4" data-testid="record-tasks">
        {items.length ? (
          <ul className="divide-y divide-border">
            {items.map((t) => (
              <li key={t.id} className="space-y-1 py-2 first:pt-0 last:pb-0">
                <Link href={staffTaskHref(t.id)} className="font-medium text-foreground hover:underline">
                  {t.title}
                </Link>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  <TaskDue task={t} now={now} zone={zone} />
                  <span>{t.assigneeName ? `For ${t.assigneeName}` : "Not assigned"}</span>
                  {t.priority !== "normal" ? <PriorityBadge priority={t.priority} /> : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No open tasks on this record.</p>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          <span className="text-sm font-medium" id={`follow-up-${relatedId}`}>
            Remind me to follow up:
          </span>
          <span role="group" aria-labelledby={`follow-up-${relatedId}`} className="flex flex-wrap gap-2">
            {QUICK_FOLLOW_UP_VALUES.map((when) => (
              <ActionButton key={when} action={quickFollowUpAction.bind(null, { relatedType, relatedId, when })} testId={`follow-up-${when}`}>
                {QUICK_FOLLOW_UP_LABELS[when]}
              </ActionButton>
            ))}
          </span>
          <ActionDialog
            title="New task on this record"
            description="Tasks are internal. Assign one to a colleague or keep it yourself."
            trigger={
              <Button variant="ghost" size="sm" data-testid="record-task-more">
                <ListTodo aria-hidden="true" />
                More options
              </Button>
            }
          >
            <ActionForm
              action={createStaffTaskAction}
              hidden={{ relatedType, relatedId }}
              fields={taskFormFields({ staff, defaults: { assignedToUserId: viewerId }, repeatsOn: true })}
              submitLabel="Create task"
              pendingLabel="Creating…"
              resetOnSuccess
              testId="record-task-form"
            />
          </ActionDialog>
        </div>
      </div>
    </SectionCard>
  );
}
