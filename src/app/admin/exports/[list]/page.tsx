import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ExportBuilder } from "@/components/admin/exports/export-builder";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { cleanListQuery, EXPORT_SCHEDULES_PATH, EXPORTS_PATH, exportList, isExportListKey, listPermission } from "@/modules/exports/centre";
import { exportColumnOptions } from "@/modules/exports/columns";
import { savedFilterOptions } from "@/modules/exports/schedule-queries";
import { requireStaff } from "@/modules/identity/authz";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Download a list" };

/** One list of the export centre: rows (all or a saved filter), columns and file type, then a download link. */
export default async function ExportListPage({ params }: { params: Promise<{ list: string }> }) {
  const { list } = await params;
  if (!isExportListKey(list)) notFound();
  const def = exportList(list);
  await requireFeature("admin.export_centre", def.feature);
  const ctx = await requireStaff(listPermission(def), def.mode);
  const [on, saved] = await Promise.all([enabledFeatures(), savedFilterOptions(ctx, def)]);
  const savedFilters = saved.map((f) => ({ ...f, query: cleanListQuery(def, f.query) })).filter((f) => f.query);
  const columnsOn = on.has("exports.columns");

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Download: ${def.label}`}
        description={def.description}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Export centre", href: EXPORTS_PATH }, { label: def.label }]}
        actions={[
          ...(on.has("exports.schedules") ? [{ label: "Send it every week", href: `${EXPORT_SCHEDULES_PATH}/new?list=${def.key}`, variant: "outline" as const }] : []),
          { label: "Open the list", href: def.listHref, variant: "outline" as const },
        ]}
      />
      <SectionCard title="What to download" headingLevel="h2">
        {def.choice && !savedFilters.length ? (
          <EmptyState title="Nothing you can download here" description="Your role cannot open any part of this list, or those parts are switched off." />
        ) : (
          <ExportBuilder
            listKey={def.key}
            columns={columnsOn ? exportColumnOptions(def.key) : []}
            csv={on.has("exports.csv")}
            savedFilters={savedFilters}
            choiceLabel={def.choice?.label}
            columnsByFilter={columnsOn && def.choice ? Object.fromEntries(savedFilters.map((f) => [f.id, exportColumnOptions(def.key, f.query)])) : undefined}
          />
        )}
      </SectionCard>
    </div>
  );
}
