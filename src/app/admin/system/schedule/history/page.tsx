import type { Metadata } from "next";
import { History } from "lucide-react";
import { z } from "zod";

import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterChips, FilterPendingRegion, FilterScope, FilterSelect } from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { TASK_RUN_OUTCOMES, TASK_RUN_TRIGGERS } from "@/db/schema";
import { env } from "@/lib/env";
import { parsePage } from "@/lib/http";
import { listTaskRuns } from "@/modules/background-tasks/queries";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { RECURRING_TASKS } from "@/server/tasks/schedule";

import { anyDevTransport } from "../../../settings/integrations/_lib/integration-status";
import { SystemNav } from "../../_components/system-nav";
import { durationLabel, RUN_STATUS_LABEL } from "../_components/labels";
import { RunStatusBadge } from "../_components/run-status-badge";

export const metadata: Metadata = { title: "Scheduled task history" };

type SP = Record<string, string | string[] | undefined>;

const PATH = "/admin/system/schedule/history";
const TRIGGER_LABEL = { schedule: "On schedule", manual: "Run now" } as const;
const TYPE_OPTIONS = RECURRING_TASKS.map((t) => ({ value: t.type, label: t.type })).sort((a, b) => a.label.localeCompare(b.label));
const OUTCOME_OPTIONS = TASK_RUN_OUTCOMES.map((o) => ({ value: o, label: RUN_STATUS_LABEL[o] }));
const TRIGGER_OPTIONS = TASK_RUN_TRIGGERS.map((t) => ({ value: t, label: TRIGGER_LABEL[t] }));
const RECURRING_TYPES = RECURRING_TASKS.map((t) => t.type) as [string, ...string[]];

/** Run history of scheduled tasks (system.jobs): newest first, filtered by task, result and how it started. */
export default async function ScheduledTaskHistoryPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireFeature("system.task_panel");
  const ctx = await requireStaff("system.jobs");
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const sp = await searchParams;
  const type = z.enum(RECURRING_TYPES).optional().catch(undefined).parse(sp.type);
  const outcome = z.enum(TASK_RUN_OUTCOMES).optional().catch(undefined).parse(sp.outcome);
  const trigger = z.enum(TASK_RUN_TRIGGERS).optional().catch(undefined).parse(sp.trigger);
  const page = parsePage(sp, { defaultSize: 50, maxSize: 100 });
  const result = await listTaskRuns({ type, outcome, trigger }, page);
  const showOutbox = staffCan(ctx, "system.dev_outbox") && anyDevTransport();
  const filtered = Boolean(type || outcome || trigger);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scheduled task history"
        description="Each run of a scheduled task: when it started, how long it took and the result. Errors show their first line only; the full error is in the task queue while the task is kept there."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "System", href: "/admin/system" }, { label: "Scheduled tasks", href: "/admin/system/schedule" }, { label: "History" }]}
      />
      <SystemNav showOutbox={showOutbox} />

      <FilterScope>
        <FilterBar paramKeys={["type", "outcome", "trigger"]}>
          <FilterSelect param="type" label="Task" allLabel="All tasks" options={TYPE_OPTIONS} />
          <FilterSelect param="outcome" label="Result" allLabel="All results" options={OUTCOME_OPTIONS} />
          <FilterSelect param="trigger" label="Started" allLabel="Schedule and Run now" options={TRIGGER_OPTIONS} />
        </FilterBar>
        <FilterChips
          filters={[
            { param: "type", label: "Task", options: TYPE_OPTIONS },
            { param: "outcome", label: "Result", options: OUTCOME_OPTIONS },
            { param: "trigger", label: "Started", options: TRIGGER_OPTIONS },
          ]}
        />
        <FilterPendingRegion>
          <DataTable
            caption="Scheduled task runs"
            rows={result.items}
            getRowId={(r) => r.id}
            columns={[
              {
                id: "started",
                header: "Started",
                primary: true,
                cell: (r) => <DateText value={r.startedAt} mode="datetime" timeZone={timeZone} className="text-sm" />,
              },
              {
                id: "task",
                header: "Task",
                cell: (r) => (
                  <span className="text-sm">
                    <code>{r.taskType}</code>
                    {r.jobId ? <span className="text-xs text-muted-foreground"> #{r.jobId}</span> : null}
                  </span>
                ),
              },
              { id: "outcome", header: "Result", cell: (r) => <RunStatusBadge status={r.outcome} /> },
              { id: "duration", header: "Took", align: "right", cell: (r) => durationLabel(r.durationMs) },
              {
                id: "trigger",
                header: "Started by",
                hideOnMobile: true,
                cell: (r) => (
                  <span className="text-sm">
                    {r.trigger === "manual" ? `Run now${r.requestedBy ? ` by ${r.requestedBy}` : ""}` : TRIGGER_LABEL.schedule}
                    {r.attempt > 1 ? <span className="block text-xs text-muted-foreground">Try {r.attempt}</span> : null}
                  </span>
                ),
              },
              {
                id: "error",
                header: "Error",
                hideOnMobile: true,
                cell: (r) => (r.error ? <span className="block max-w-md break-words text-sm text-danger-strong">{r.error}</span> : <span className="text-muted-foreground">—</span>),
              },
            ]}
            empty={
              <EmptyState
                icon={<History />}
                title={filtered ? "No runs match these filters" : "No runs recorded yet"}
                description="Runs are recorded while the run history switch is on, and kept for the days set on Scheduled tasks."
              />
            }
            footer={<Pagination pathname={PATH} searchParams={sp} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="runs" />}
          />
        </FilterPendingRegion>
      </FilterScope>
    </div>
  );
}
