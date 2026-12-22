import type { Metadata } from "next";
import Link from "next/link";

import { ScheduleForm } from "@/components/admin/exports/schedule-form";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { EXPORT_SCHEDULES_PATH, EXPORTS_PATH, isExportListKey } from "@/modules/exports/centre";
import { exportColumnOptions } from "@/modules/exports/columns";
import { availableExportLists, exportRecipientOptions, savedFilterOptions } from "@/modules/exports/schedule-queries";
import { requireStaff } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "New weekly export" };

/** First the list (among those this staff member may open), then the form for that list. */
export default async function NewExportSchedulePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireFeature("admin.export_centre", "exports.schedules");
  const ctx = await requireStaff();
  const sp = await searchParams;
  const lists = await availableExportLists(ctx);
  const listParam = typeof sp.list === "string" ? sp.list : undefined;
  const def = isExportListKey(listParam) ? lists.find((l) => l.key === listParam) : undefined;
  const breadcrumbs = [{ label: "Command Centre", href: "/admin" }, { label: "Export centre", href: EXPORTS_PATH }, { label: "Weekly exports", href: EXPORT_SCHEDULES_PATH }, { label: "New" }];

  if (!def) {
    return (
      <div className="space-y-6">
        <PageHeader title="New weekly export" description="Choose the list to send every week." breadcrumbs={breadcrumbs} />
        {lists.length ? (
          <SectionCard title="Lists you can send" headingLevel="h2">
            <ul className="divide-y divide-border">
              {lists.map((l) => (
                <li key={l.key} className="py-3">
                  <Link href={`${EXPORT_SCHEDULES_PATH}/new?list=${l.key}`} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                    {l.label}
                  </Link>
                  <p className="text-sm text-muted-foreground">{l.description}</p>
                </li>
              ))}
            </ul>
          </SectionCard>
        ) : (
          <EmptyState title="No lists to send" description="Your role cannot open any of the lists of the export centre, or they are switched off." />
        )}
      </div>
    );
  }

  const [on, saved, recipients, maxRecipients] = await Promise.all([enabledFeatures(), savedFilterOptions(ctx, def), exportRecipientOptions(def), getSetting("exports.max_recipients")]);
  return (
    <div className="space-y-6">
      <PageHeader title={`New weekly export: ${def.label}`} description={def.description} breadcrumbs={breadcrumbs} />
      <SectionCard headingLevel="h2" title="Settings">
        <ScheduleForm
          def={def}
          columns={on.has("exports.columns") ? exportColumnOptions(def.key) : []}
          csv={on.has("exports.csv")}
          savedFilters={saved}
          recipients={recipients}
          maxRecipients={maxRecipients}
        />
      </SectionCard>
    </div>
  );
}
