import { Pause, Play, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import { ActionButton } from "@/components/admin/action-button";
import { ScheduleForm } from "@/components/admin/exports/schedule-form";
import { userNames } from "@/components/admin/queries";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { deleteExportScheduleAction, toggleExportScheduleAction } from "@/modules/exports/actions";
import { EXPORT_FORMAT_LABELS, EXPORT_SCHEDULES_PATH, EXPORTS_PATH, exportChoiceLabel, exportList, exportScheduleDownloadPath } from "@/modules/exports/centre";
import { exportColumnOptions } from "@/modules/exports/columns";
import { canEditSchedule, exportRecipientOptions, getExportSchedule, savedFilterOptions } from "@/modules/exports/schedule-queries";
import { EXPORT_WEEKDAY_LABELS, exportHourLabel } from "@/modules/exports/schedule-schemas";
import { requireStaff } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Weekly export" };

/** One weekly export: its creator (or settings.manage) edits, pauses or deletes it; others with the list see it. */
export default async function ExportSchedulePage({ params }: { params: Promise<{ id: string }> }) {
  await requireFeature("admin.export_centre", "exports.schedules");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const ctx = await requireStaff();
  const schedule = await getExportSchedule(ctx, id);
  if (!schedule) notFound();
  const def = exportList(schedule.listKey);
  const editable = canEditSchedule(ctx, schedule);
  const [on, names, recipients, saved, maxRecipients] = await Promise.all([
    enabledFeatures(),
    userNames([...schedule.recipientUserIds, schedule.createdByUserId]),
    editable ? exportRecipientOptions(def) : Promise.resolve([]),
    editable ? savedFilterOptions(ctx, def) : Promise.resolve([]),
    getSetting("exports.max_recipients"),
  ]);
  const listOn = on.has(def.feature);
  const columnLabels = new Map(exportColumnOptions(def.key).map((c) => [c.id, c.label]));
  const lost = editable ? schedule.recipientUserIds.filter((u) => !recipients.some((r) => r.value === u)).length : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={schedule.name}
        description={`${def.label}, every ${EXPORT_WEEKDAY_LABELS[schedule.weekday]} at ${exportHourLabel(schedule.hour)} (India time).`}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Export centre", href: EXPORTS_PATH }, { label: "Weekly exports", href: EXPORT_SCHEDULES_PATH }, { label: schedule.name }]}
        actions={
          schedule.recipientUserIds.includes(ctx.user.id) && listOn
            ? [{ label: "Download now", href: exportScheduleDownloadPath(schedule.id), variant: "outline" }]
            : undefined
        }
      />

      <SectionCard
        title="Now"
        headingLevel="h2"
        action={
          editable ? (
            <div className="flex flex-wrap gap-2">
              <ActionButton
                action={toggleExportScheduleAction.bind(null, { id: schedule.id, enabled: !schedule.enabled })}
                icon={schedule.enabled ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                testId="export-schedule-toggle"
              >
                {schedule.enabled ? "Pause" : "Switch on"}
              </ActionButton>
              <ActionButton
                action={deleteExportScheduleAction.bind(null, { id: schedule.id })}
                variant="destructive"
                icon={<Trash2 aria-hidden="true" />}
                confirm={{ title: "Delete this weekly export?", description: "Nobody gets it any more. Files already downloaded are not affected.", confirmLabel: "Delete", destructive: true }}
                testId="export-schedule-delete"
              >
                Delete
              </ActionButton>
            </div>
          ) : undefined
        }
      >
        <KeyValueList
          columns={2}
          items={[
            {
              label: "Status",
              value: listOn ? (
                <StatusBadge tone={schedule.enabled ? "success" : "neutral"}>{schedule.enabled ? "On" : "Paused"}</StatusBadge>
              ) : (
                <StatusBadge tone="warning">List switched off: nothing is sent</StatusBadge>
              ),
            },
            { label: "File", value: EXPORT_FORMAT_LABELS[schedule.format === "csv" && on.has("exports.csv") ? "csv" : "xlsx"] },
            { label: "Rows", value: exportChoiceLabel(def, schedule.query) ?? (schedule.query ? "A saved filter" : "All rows") },
            { label: "Columns", value: schedule.columns.length ? schedule.columns.map((c) => columnLabels.get(c) ?? c).join(", ") : "Every column" },
            { label: "Who gets it", value: schedule.recipientUserIds.map((u) => names.get(u) ?? "Former staff member").join(", ") },
            { label: "Last sent", value: schedule.lastSentAt ? <DateText value={schedule.lastSentAt} mode="datetime" /> : "Not yet" },
            { label: "Made by", value: (schedule.createdByUserId && names.get(schedule.createdByUserId)) || "Unknown" },
          ]}
        />
        {editable ? null : <p className="mt-4 text-sm text-muted-foreground">Only the person who made it, or an administrator, can change it.</p>}
      </SectionCard>

      {editable ? (
        <SectionCard title="Change it" headingLevel="h2">
          {lost ? (
            <p className="mb-4 text-sm text-muted-foreground">
              {lost === 1 ? "1 person chosen earlier can no longer open this list and is" : `${lost} people chosen earlier can no longer open this list and are`} not listed. Saving
              removes them.
            </p>
          ) : null}
          <ScheduleForm
            def={def}
            schedule={schedule}
            columns={on.has("exports.columns") ? exportColumnOptions(def.key) : []}
            csv={on.has("exports.csv")}
            savedFilters={saved}
            recipients={recipients}
            maxRecipients={maxRecipients}
          />
        </SectionCard>
      ) : null}
    </div>
  );
}
