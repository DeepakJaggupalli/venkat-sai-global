import { FileUp } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ImportBatchStatus } from "@/components/admin/imports/import-history";
import { UndoImportButton } from "@/components/admin/imports/undo-import-button";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { KeyValueList } from "@/components/shared/key-value-list";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import type { LeadStatus, RequirementStatus } from "@/db/schema/operations";
import { requireStaff } from "@/modules/identity/authz";
import { IMPORT_CENTRE_PATH, IMPORT_KIND_FEATURE, IMPORT_KIND_LABELS, type DataImportKind } from "@/modules/imports/fields";
import { getImportBatch, undoOpenUntil, type ImportedRecord } from "@/modules/imports/queries";
import { LEAD_STATUS_LABELS, REQUIREMENT_STATUS_LABELS } from "@/modules/operations/constants";
import { staffLeadHref, staffRequirementHref } from "@/modules/operations/links";
import { getSetting } from "@/modules/settings";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

import { isUuid, staffTimeZone } from "../../pipeline/_shared/server";

export const metadata: Metadata = { title: "Import" };

const LINK = "font-medium text-foreground underline-offset-4 hover:underline";

function recordHref(kind: DataImportKind, id: string): string {
  return kind === "leads" ? staffLeadHref(id) : staffRequirementHref(id);
}

function statusLabel(kind: DataImportKind, status: ImportedRecord["status"]): string {
  return kind === "leads" ? LEAD_STATUS_LABELS[status as LeadStatus] : REQUIREMENT_STATUS_LABELS[status as RequirementStatus];
}

/** /admin/imports/[id] — one import: counts, who and when, and the records it added that still exist. */
export default async function ImportBatchPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff(["leads.manage", "requirements.manage"], "any");
  await requireFeature("admin.import_centre");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const batch = await getImportBatch(ctx, id);
  if (!batch) notFound();
  await requireFeature(IMPORT_KIND_FEATURE[batch.kind]);
  const [on, undoHours] = await Promise.all([enabledFeatures(), getSetting("imports.undo_hours")]);
  const tz = staffTimeZone(ctx);
  // Decides whether Undo shows; the service checks the time again.
  const now = new Date();
  const undoUntil = undoOpenUntil(batch.createdAt, undoHours);
  const canUndo = on.has("imports.undo") && !batch.undoneAt && batch.createdCount > 0 && undoUntil.getTime() > now.getTime();

  return (
    <div className="space-y-6">
      <PageHeader
        title={batch.fileName}
        description={`${IMPORT_KIND_LABELS[batch.kind]} imported from Excel.`}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Import centre", href: IMPORT_CENTRE_PATH }, { label: batch.fileName }]}
        status={<ImportBatchStatus batch={batch} timeZone={tz} />}
        actions={canUndo ? <UndoImportButton batchId={batch.id} fileName={batch.fileName} created={batch.createdCount} /> : undefined}
      />

      <SectionCard title="Summary">
        <KeyValueList
          columns={2}
          items={[
            { label: "Rows in the file", value: batch.totalRows.toLocaleString("en-IN") },
            { label: "Added", value: batch.createdCount.toLocaleString("en-IN") },
            { label: "Skipped", value: batch.skippedCount.toLocaleString("en-IN"), hint: "Rows with problems and possible duplicates that were not ticked." },
            { label: "Rows with problems", value: batch.errorCount.toLocaleString("en-IN") },
            { label: "Imported by", value: batch.createdByName ?? "Former staff" },
            { label: "Imported on", value: <DateText value={batch.createdAt} mode="datetime" timeZone={tz} /> },
            ...(canUndo ? [{ label: "Can be undone until", value: <DateText value={undoUntil} mode="datetime" timeZone={tz} /> }] : []),
          ]}
        />
      </SectionCard>

      <section aria-labelledby="import-records" className="space-y-3">
        <h2 id="import-records" className="font-heading text-lg font-semibold text-foreground">
          {batch.kind === "leads" ? "Leads added" : "Requirements added"}
        </h2>
        <DataTable
          caption={batch.kind === "leads" ? "Leads added by this import" : "Requirements added by this import"}
          rows={batch.records}
          getRowId={(r) => r.id}
          columns={[
            { id: "row", header: "Row", cell: (r) => r.rowNumber, nowrap: true },
            {
              id: "record",
              header: batch.kind === "leads" ? "Lead" : "Requirement",
              primary: true,
              cell: (r) => (
                <span className="block min-w-0">
                  <Link href={recordHref(batch.kind, r.id)} className={LINK}>
                    {r.code} · {r.name}
                  </Link>
                  {r.organizationName ? <span className="block text-xs text-muted-foreground">{r.organizationName}</span> : null}
                </span>
              ),
            },
            { id: "status", header: "Status", cell: (r) => statusLabel(batch.kind, r.status) },
          ]}
          empty={
            <EmptyState
              icon={<FileUp aria-hidden="true" />}
              title="No records from this import"
              description={batch.undoneAt ? "This import was undone and every record it added was removed." : "Nothing was added, or the records were deleted since."}
            />
          }
        />
      </section>
    </div>
  );
}
