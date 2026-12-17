import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ClipboardCheck } from "lucide-react";

import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import { PRIORITY_OPTIONS } from "@/components/admin/priority-badge";
import { listStaffOptions } from "@/components/admin/queries";
import { taskColumns } from "@/components/admin/staff-tasks/task-columns";
import { TaskDetail } from "@/components/admin/staff-tasks/task-detail";
import { taskFormFields } from "@/components/admin/staff-tasks/task-fields";
import { TeamLoad } from "@/components/admin/staff-tasks/team-load";
import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterSelect } from "@/components/shared/filters";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { Button } from "@/components/ui/button";
import { parsePage } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { createStaffTaskAction } from "@/modules/operations/admin-actions";
import { staffRelatedHref } from "@/modules/operations/links";
import { getStaffTask, listStaffTasks, recordViewLabel, taskViewCounts, teamTaskLoad } from "@/modules/operations/queries";
import { taskListFiltersSchema } from "@/modules/operations/schemas";
import { staffZone } from "@/modules/operations/task-access";
import { canSeeAllTasks, DONE_VIEW_DAYS, TASK_VIEW_LABELS, type TaskView } from "@/modules/operations/task-rules";
import { getSetting } from "@/modules/settings";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "My tasks" };

type SP = Record<string, string | string[] | undefined>;

/** Tab of a list view (Today is the page without a view). No tab has view=record, so the record view marks none. */
const tabHref = (view: TaskView) => (view === "today" ? "/admin/tasks" : `/admin/tasks?view=${view}`);

const EMPTY: Record<TaskView, { title: string; description: string }> = {
  today: { title: "Nothing for today", description: "Tasks due today, and your tasks with no due time, appear here." },
  overdue: { title: "Nothing overdue", description: "Open tasks past their due time appear here." },
  upcoming: { title: "Nothing coming up", description: "Your tasks due after today appear here." },
  done: { title: "Nothing finished yet", description: `Tasks you finished or cancelled in the last ${DONE_VIEW_DAYS} days appear here.` },
  created: { title: "No tasks for others", description: "Open tasks you created for colleagues appear here." },
  team: { title: "No open tasks", description: "Open tasks of the whole team appear here." },
  record: { title: "No tasks on this record", description: "Add a follow-up from the record page." },
};

/**
 * My tasks: Today (default), Overdue, Upcoming, Done, Created by me, Team (tasks.team) and the tasks of one record.
 * Every list applies the visibility rule; days are the viewer's own. Snooze and Repeat need ops.staff_tasks; the rest
 * of the page is not switchable (it predates the switches and other pages rely on it).
 */
export default async function StaffTasksPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await requireStaff();
  await requireFeature("ops.staff_tasks");
  const sp = await searchParams;
  const f = taskListFiltersSchema.parse({ view: sp.view, priority: sp.priority, assignee: sp.assignee, type: sp.type, id: sp.id, task: sp.task });
  const teamOk = canSeeAllTasks(ctx);
  const recordLabel = f.view === "record" && f.type && f.id ? await recordViewLabel(ctx, f.type, f.id) : null;
  const view: TaskView = (f.view === "team" && !teamOk) || (f.view === "record" && !recordLabel) ? "today" : f.view;
  const page = parsePage(sp, { defaultSize: 25 });
  const now = new Date();
  const zone = staffZone(ctx);

  const [result, counts, staff, selected, load, morningHour] = await Promise.all([
    listStaffTasks(ctx, { view, priority: f.priority, assigneeId: view === "team" ? f.assignee : undefined, relatedType: f.type, relatedId: f.id }, page, now),
    taskViewCounts(ctx, now),
    listStaffOptions(),
    f.task ? getStaffTask(ctx, f.task) : Promise.resolve(null),
    view === "team" ? teamTaskLoad(ctx, now) : Promise.resolve([]),
    getSetting("staff_tasks.summary_hour"),
  ]);
  // Snooze and repeating tasks are part of staff tasks (ops.staff_tasks, checked above).
  const snooze = { zone, morningHour };

  // Keeps the view (and its team or record filter) when a task is opened or closed.
  const viewQuery = new URLSearchParams();
  if (view !== "today") viewQuery.set("view", view);
  if (view === "team" && f.assignee) viewQuery.set("assignee", f.assignee);
  if (view === "record" && f.type && f.id) {
    viewQuery.set("type", f.type);
    viewQuery.set("id", f.id);
  }
  const listHref = `/admin/tasks${viewQuery.size ? `?${viewQuery}` : ""}`;
  const taskHref = (id: string) => `/admin/tasks?task=${id}${viewQuery.size ? `&${viewQuery}` : ""}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My tasks"
        description="Your tasks and follow-ups, and the ones you set for colleagues. Due reminders are sent automatically."
        meta={
          <span className="text-sm text-muted-foreground">
            {counts.today} for today · {counts.overdue} overdue
          </span>
        }
        actions={
          <ActionDialog
            title="New task"
            description="Tasks are internal. Assign one to a colleague or leave it with yourself."
            trigger={<Button data-testid="new-task">New task</Button>}
          >
            <ActionForm
              action={createStaffTaskAction}
              testId="new-task-form"
              fields={taskFormFields({ staff, defaults: { assignedToUserId: ctx.user.id }, repeatsOn: true })}
              submitLabel="Create task"
              pendingLabel="Creating…"
              resetOnSuccess
            />
          </ActionDialog>
        }
      />

      {/* The view shown, not the URL: ?view=mine, a Team link without tasks.team or a removed record show Today. */}
      <LinkTabs
        label="Task views"
        activeHref={tabHref(view)}
        items={[
          { href: tabHref("today"), label: TASK_VIEW_LABELS.today, count: counts.today },
          { href: tabHref("overdue"), label: TASK_VIEW_LABELS.overdue, count: counts.overdue },
          { href: tabHref("upcoming"), label: TASK_VIEW_LABELS.upcoming },
          { href: tabHref("done"), label: TASK_VIEW_LABELS.done },
          { href: tabHref("created"), label: TASK_VIEW_LABELS.created },
          ...(teamOk ? [{ href: tabHref("team"), label: TASK_VIEW_LABELS.team }] : []),
        ]}
      />

      {view === "record" && f.type && f.id ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-lg font-semibold">Tasks on {recordLabel}</h2>
          <Link href={staffRelatedHref(f.type, f.id)} className="inline-flex items-center gap-1 text-sm text-teal-strong underline underline-offset-4">
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to the record
          </Link>
        </div>
      ) : null}

      {selected ? <TaskDetail task={selected} viewer={ctx} staff={staff} now={now} zone={zone} repeatsOn snooze={snooze} closeHref={listHref} /> : null}

      {view === "team" ? <TeamLoad rows={load} selectedId={f.assignee} /> : null}

      <FilterBar paramKeys={view === "team" ? ["priority", "assignee"] : ["priority"]}>
        <FilterSelect param="priority" label="Priority" allLabel="Any priority" options={PRIORITY_OPTIONS} />
        {view === "team" ? <FilterSelect param="assignee" label="Assigned to" allLabel="Anyone" options={staff} /> : null}
      </FilterBar>

      <DataTable
        caption={view === "record" ? `Tasks on ${recordLabel}` : `Tasks: ${TASK_VIEW_LABELS[view]}`}
        rows={result.items}
        getRowId={(t) => t.id}
        columns={taskColumns({ viewer: ctx, now, zone, taskHref, snooze, showAssignee: view !== "today" && view !== "overdue" && view !== "upcoming" })}
        empty={<EmptyState icon={<ClipboardCheck />} title={EMPTY[view].title} description={EMPTY[view].description} />}
        footer={
          <Pagination pathname="/admin/tasks" searchParams={sp} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="tasks" />
        }
      />
    </div>
  );
}
