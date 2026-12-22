import { CalendarClock, FileDown } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { exportListPath, EXPORT_SCHEDULES_PATH, type ExportListDef } from "@/modules/exports/centre";
import { availableExportLists } from "@/modules/exports/schedule-queries";
import { requireStaff } from "@/modules/identity/authz";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Export centre" };

/**
 * Export centre (admin.export_centre): every list this staff member may download, each while its own switch is on.
 * Each download keeps the list's permission, masking and the download log; the Excel buttons on the lists are unchanged.
 */
export default async function ExportCentrePage() {
  await requireFeature("admin.export_centre");
  const ctx = await requireStaff();
  const [lists, on] = await Promise.all([availableExportLists(ctx), enabledFeatures()]);
  const choices = [on.has("exports.columns") ? "choose the columns" : null, on.has("exports.csv") ? "pick Excel or CSV" : null].filter(Boolean);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Export centre"
        description={`Download the main lists of the Command Centre${choices.length ? ` and ${choices.join(" and ")}` : ""}. Each file follows your own permissions: details your role may not see in full stay masked, and every download is logged.`}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Export centre" }]}
        actions={on.has("exports.schedules") ? [{ label: "Weekly exports", href: EXPORT_SCHEDULES_PATH, variant: "outline", icon: <CalendarClock aria-hidden="true" /> }] : undefined}
      />

      <DataTable<ExportListDef>
        caption="Lists you can download"
        rows={lists}
        getRowId={(l) => l.key}
        columns={[
          {
            id: "list",
            header: "List",
            primary: true,
            cell: (l) => (
              <div className="space-y-0.5">
                <p className="font-medium">{l.label}</p>
                <p className="text-sm text-muted-foreground">{l.description}</p>
              </div>
            ),
          },
          {
            id: "actions",
            header: "Download",
            cell: (l) => (
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm">
                  <Link href={exportListPath(l.key)} aria-label={`Download ${l.label}`}>
                    <FileDown aria-hidden="true" />
                    Download
                  </Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href={l.listHref} aria-label={`Open the list: ${l.label}`}>
                    Open the list
                  </Link>
                </Button>
              </div>
            ),
          },
        ]}
        empty={<EmptyState title="No lists to download" description="Your role cannot open any of the lists offered here, or they are switched off in Settings, Modules." />}
      />
    </div>
  );
}
