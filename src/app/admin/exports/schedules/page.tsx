import type { Metadata } from "next";

import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { EXPORT_FORMAT_LABELS, EXPORT_SCHEDULES_PATH, EXPORTS_PATH, exportSchedulePath, exportScheduleDownloadPath } from "@/modules/exports/centre";
import { availableExportLists, listExportSchedules, type ExportScheduleListItem } from "@/modules/exports/schedule-queries";
import { EXPORT_WEEKDAY_LABELS, exportHourLabel } from "@/modules/exports/schedule-schemas";
import { requireStaff } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Weekly exports" };

/** Weekly exports of the lists this staff member may open. Creating needs the list's permission. */
export default async function ExportSchedulesPage() {
  await requireFeature("admin.export_centre", "exports.schedules");
  const ctx = await requireStaff();
  const [rows, lists, max, on] = await Promise.all([listExportSchedules(ctx), availableExportLists(ctx), getSetting("exports.max_schedules"), enabledFeatures()]);
  const csvOn = on.has("exports.csv");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Weekly exports"
        description={`Chosen staff get an email and a notice with a download link on the day and time set (India time). The file is made when they open the link, with their own permissions, so nothing is stored but these settings. The office can keep up to ${max} weekly exports.`}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Export centre", href: EXPORTS_PATH }, { label: "Weekly exports" }]}
        actions={lists.length ? [{ label: "New weekly export", href: `${EXPORT_SCHEDULES_PATH}/new` }] : undefined}
      />

      <DataTable<ExportScheduleListItem>
        caption="Weekly exports"
        rows={rows}
        getRowId={(r) => r.id}
        rowLink={(r) => ({ href: exportSchedulePath(r.id), label: `Open ${r.name}` })}
        columns={[
          {
            id: "name",
            header: "Name",
            primary: true,
            cell: (r) => (
              <div className="space-y-0.5">
                <p className="font-medium">{r.name}</p>
                <p className="text-sm text-muted-foreground">{r.listLabel}</p>
              </div>
            ),
          },
          { id: "when", header: "When", cell: (r) => `${EXPORT_WEEKDAY_LABELS[r.weekday]}, ${exportHourLabel(r.hour)}` },
          { id: "format", header: "File", cell: (r) => EXPORT_FORMAT_LABELS[r.format === "csv" && csvOn ? "csv" : "xlsx"] },
          { id: "people", header: "People", align: "right", cell: (r) => r.recipients },
          {
            id: "status",
            header: "Status",
            cell: (r) =>
              r.listOff ? (
                <StatusBadge tone="warning">List switched off</StatusBadge>
              ) : (
                <StatusBadge tone={r.enabled ? "success" : "neutral"}>{r.enabled ? "On" : "Paused"}</StatusBadge>
              ),
          },
          { id: "last", header: "Last sent", cell: (r) => (r.lastSentAt ? <DateText value={r.lastSentAt} mode="datetime" /> : <span className="text-muted-foreground">Not yet</span>), hideOnMobile: true },
          {
            id: "mine",
            header: "Your link",
            hideOnMobile: true,
            cell: (r) =>
              r.isRecipient && !r.listOff ? (
                <a href={exportScheduleDownloadPath(r.id)} className="relative z-10 text-sm font-medium text-teal-strong underline-offset-4 hover:underline">
                  Download now
                </a>
              ) : (
                <span className="text-muted-foreground">-</span>
              ),
          },
        ]}
        empty={
          <EmptyState
            title="No weekly exports yet"
            description="Make one to send a list to chosen staff every week."
            primaryAction={lists.length ? { label: "New weekly export", href: `${EXPORT_SCHEDULES_PATH}/new` } : undefined}
          />
        }
      />
    </div>
  );
}
