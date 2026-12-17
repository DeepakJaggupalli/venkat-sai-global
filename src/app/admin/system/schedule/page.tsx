import type { Metadata } from "next";
import Link from "next/link";

import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { env } from "@/lib/env";
import { listScheduledTasks } from "@/modules/background-tasks/queries";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";

import { SettingsGroupCard } from "../../settings/_components/settings-group-card";
import { settingGroups } from "../../settings/_lib/catalog";
import { loadSettingStates } from "../../settings/_lib/settings-admin";
import { anyDevTransport } from "../../settings/integrations/_lib/integration-status";
import { SystemNav } from "../_components/system-nav";
import { ScheduledTaskTable } from "./_components/task-table";

export const metadata: Metadata = { title: "Scheduled tasks" };

const SETTINGS_GROUP = "Background tasks";

/**
 * Scheduled tasks (system.jobs, switch system.task_panel): every recurring background task with its switch or pause,
 * last run and result, next run, the last 7 days, Run now and its history. Pause and resume need settings.flags.
 */
export default async function ScheduledTasksPage() {
  await requireFeature("system.task_panel");
  const ctx = await requireStaff("system.jobs");
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const groupKeys = settingGroups().find((g) => g.group === SETTINGS_GROUP)?.keys ?? [];
  const [tasks, historyOn, maxPauseDays, states] = await Promise.all([
    listScheduledTasks(),
    featureOn("system.task_history"),
    getSetting("background_tasks.max_pause_days"),
    loadSettingStates(groupKeys),
  ]);
  const showOutbox = staffCan(ctx, "system.dev_outbox") && anyDevTransport();
  const canPause = staffCan(ctx, "settings.flags");
  const failing = tasks.filter((t) => t.lastRun?.status === "dead").length;
  const paused = tasks.filter((t) => t.state === "paused").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scheduled tasks"
        description="Background work that runs by itself on a timetable: reminders, clean-ups and data deletion. Tasks with a switch are turned on and off in Settings, Modules; the others can be paused here."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "System", href: "/admin/system" }, { label: "Scheduled tasks" }]}
      />
      <SystemNav showOutbox={showOutbox} />

      {!historyOn ? (
        <Callout tone="info" title="Run history is switched off">
          New runs are not recorded, so last runs come from the task queue and the 7-day counts stop.{" "}
          <Link href="/admin/settings/modules#flag-system.task_history" className="font-medium underline underline-offset-2">
            Switch it on in Modules
          </Link>
        </Callout>
      ) : null}
      {failing ? (
        <Callout tone="danger" title={`${failing} task${failing === 1 ? "" : "s"} failed on the last run`}>
          Open its history to read the error, fix the cause, then press Run now. Failed runs are also listed in the{" "}
          <Link href="/admin/system/tasks?status=dead" className="font-medium underline underline-offset-2">
            task queue
          </Link>
          .
        </Callout>
      ) : null}
      {paused ? (
        <Callout tone="warning" title={`${paused} task${paused === 1 ? " is" : "s are"} paused`}>
          Paused tasks do not run on their schedule. Run now still works.
        </Callout>
      ) : null}
      {!canPause ? (
        <Callout tone="info" title="View only for pauses">
          Pausing and resuming tasks needs the permission to switch modules.
        </Callout>
      ) : null}

      <SectionCard title="Every scheduled task" description="Times are in your time zone. The next run is when the scheduler next queues the task; a busy queue can start it a little later." flush>
        <ScheduledTaskTable tasks={tasks} timeZone={timeZone} canPause={canPause} maxPauseDays={maxPauseDays} />
      </SectionCard>

      <SettingsGroupCard
        group={SETTINGS_GROUP}
        title="Run history and pauses"
        description="How long the run history is kept, and the longest pause for tasks that delete old personal data."
        keys={groupKeys}
        states={states}
        canEdit={staffCan(ctx, "settings.manage")}
        currencies={[]}
        countries={[]}
        timeZone={timeZone}
      />
    </div>
  );
}
