import { History, Play } from "lucide-react";
import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { FEATURES } from "@/config/features";
import type { ScheduledTask } from "@/modules/background-tasks/queries";

import { runRecurringNowAction } from "../../actions";
import { durationLabel, everyLabel } from "./labels";
import { PauseControl } from "./pause-control";
import { RunStatusBadge } from "./run-status-badge";

type Props = {
  tasks: ScheduledTask[];
  timeZone: string;
  canPause: boolean;
  maxPauseDays: number;
};

function switchName(task: ScheduledTask): string {
  return task.feature ? FEATURES[task.feature].name.split(" (")[0]! : "";
}

function StateCell({ task, timeZone }: { task: ScheduledTask; timeZone: string }) {
  if (task.state === "no_handler") return <StatusBadge tone="warning" size="sm">No handler</StatusBadge>;
  const switchLink = task.feature ? (
    <Link href={`/admin/settings/modules#flag-${task.feature}`} className="block text-xs text-muted-foreground underline-offset-2 hover:underline">
      Switch: {switchName(task)}
    </Link>
  ) : null;
  if (task.state === "switched_off") {
    return (
      <span className="flex flex-col items-start gap-1">
        <StatusBadge tone="neutral" size="sm">Switched off</StatusBadge>
        {switchLink}
      </span>
    );
  }
  if (task.state === "paused") {
    return (
      <span className="flex flex-col items-start gap-1">
        <StatusBadge tone="warning" size="sm">Paused</StatusBadge>
        <span className="block text-xs text-muted-foreground">
          {task.pause?.until ? (
            <>
              Resumes by itself <DateText value={task.pause.until} mode="datetime" timeZone={timeZone} />
            </>
          ) : (
            "Until someone resumes it"
          )}
        </span>
        {task.deletesData ? <span className="block text-xs text-warning-strong">Personal data is kept longer while paused</span> : null}
      </span>
    );
  }
  return (
    <span className="flex flex-col items-start gap-1">
      <StatusBadge tone="success" size="sm">On</StatusBadge>
      {switchLink}
    </span>
  );
}

function LastRunCell({ task, timeZone }: { task: ScheduledTask; timeZone: string }) {
  const run = task.lastRun;
  return (
    <span className="flex flex-col items-start gap-1 text-sm">
      {task.runningNow ? <RunStatusBadge status="running" /> : null}
      {run ? (
        <>
          <span className="block">
            <DateText value={run.at} mode="datetime" timeZone={timeZone} />
          </span>
          <span className="flex flex-wrap items-center gap-2">
            {run.status !== "running" || !task.runningNow ? <RunStatusBadge status={run.status} /> : null}
            {run.durationMs !== null ? <span className="text-xs text-muted-foreground">{durationLabel(run.durationMs)}</span> : null}
            {run.trigger === "manual" ? <span className="text-xs text-muted-foreground">Run now</span> : null}
          </span>
          {run.error ? <span className="block max-w-xs truncate text-xs text-danger-strong" title={run.error}>{run.error}</span> : null}
        </>
      ) : (
        <span className="text-muted-foreground">Not run yet</span>
      )}
    </span>
  );
}

function NextRunCell({ task, timeZone }: { task: ScheduledTask; timeZone: string }) {
  if (task.dueNow) return <span className="text-sm">At the next scheduler check</span>;
  if (task.nextRun) return <DateText value={task.nextRun} mode="datetime" timeZone={timeZone} className="text-sm" />;
  return <span className="text-muted-foreground">—</span>;
}

/** Every scheduled task with its state, last and next run, the last 7 days and its actions. */
export function ScheduledTaskTable({ tasks, timeZone, canPause, maxPauseDays }: Props) {
  return (
    <DataTable
      caption="Scheduled tasks"
      rows={tasks}
      getRowId={(t) => t.type}
      columns={[
        {
          id: "task",
          header: "Task",
          primary: true,
          cell: (t) => (
            <span className="block min-w-0 max-w-md">
              <span className="block font-medium">{t.description}</span>
              <span className="text-xs text-muted-foreground">
                <code>{t.type}</code> · {everyLabel(t.everyMinutes)}
                {t.deletesData ? " · deletes old data" : ""}
              </span>
            </span>
          ),
        },
        { id: "state", header: "On or off", cell: (t) => <StateCell task={t} timeZone={timeZone} /> },
        { id: "last", header: "Last run", cell: (t) => <LastRunCell task={t} timeZone={timeZone} /> },
        { id: "next", header: "Next run", hideOnMobile: true, cell: (t) => <NextRunCell task={t} timeZone={timeZone} /> },
        {
          id: "week",
          header: "Last 7 days",
          hideOnMobile: true,
          cell: (t) => (
            <span className="text-sm">
              {t.week.succeeded} succeeded
              {t.week.failed ? <span className="block text-warning-strong">{t.week.failed} failed, retried</span> : null}
              {t.week.dead ? <span className="block text-danger-strong">{t.week.dead} failed</span> : null}
            </span>
          ),
        },
        {
          id: "actions",
          header: "Actions",
          align: "right",
          cell: (t) => (
            <span className="flex flex-wrap justify-end gap-2">
              {t.hasHandler && t.state !== "switched_off" ? (
                <ActionButton action={runRecurringNowAction.bind(null, { type: t.type })} icon={<Play aria-hidden className="size-3.5" />} testId={`run-now-${t.type}`}>
                  Run now<span className="sr-only"> {t.description}</span>
                </ActionButton>
              ) : null}
              {canPause && !t.feature && t.hasHandler ? <PauseControl task={t} maxPauseDays={maxPauseDays} /> : null}
              <Button asChild variant="ghost" size="sm">
                <Link href={`/admin/system/schedule/history?type=${encodeURIComponent(t.type)}`}>
                  <History aria-hidden className="size-3.5" />
                  History<span className="sr-only"> of {t.description}</span>
                </Link>
              </Button>
            </span>
          ),
        },
      ]}
      empty={<EmptyState title="No scheduled tasks" description="Scheduled tasks appear here when a module adds one." />}
    />
  );
}
