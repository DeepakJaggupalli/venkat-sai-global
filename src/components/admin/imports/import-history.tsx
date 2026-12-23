import { History } from "lucide-react";
import Link from "next/link";

import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { Pagination } from "@/components/shared/pagination";
import { StatusBadge } from "@/components/shared/status-badge";
import type { Paginated, SearchParams } from "@/lib/http";
import { IMPORT_CENTRE_PATH, importBatchHref, IMPORT_KIND_LABELS } from "@/modules/imports/fields";
import type { ImportBatchItem } from "@/modules/imports/queries";

import { UndoImportButton } from "./undo-import-button";

const LINK = "font-medium text-foreground underline-offset-4 hover:underline";

/** Imported, or undone (with how many records the undo removed, by whom and when). */
export function ImportBatchStatus({ batch, timeZone }: { batch: ImportBatchItem; timeZone: string }) {
  if (batch.undoneAt) {
    return (
      <span className="block space-y-1">
        <StatusBadge tone="neutral" size="sm">
          Undone
        </StatusBadge>
        <span className="block text-xs text-muted-foreground">
          {batch.undoneCount ?? 0} removed by {batch.undoneByName ?? "former staff"}, <DateText value={batch.undoneAt} mode="datetime" timeZone={timeZone} />
        </span>
      </span>
    );
  }
  return (
    <StatusBadge tone="success" size="sm">
      Imported
    </StatusBadge>
  );
}

/** Import history (newest first) with Undo while the undo window is open and imports.undo is on. */
export function ImportHistory({
  result,
  searchParams,
  timeZone,
  canUndo,
  undoUntil,
  now,
}: {
  result: Paginated<ImportBatchItem>;
  searchParams: SearchParams;
  timeZone: string;
  canUndo: boolean;
  undoUntil: (b: ImportBatchItem) => Date;
  now: Date;
}) {
  const undoable = (b: ImportBatchItem) => canUndo && !b.undoneAt && b.createdCount > 0 && undoUntil(b).getTime() > now.getTime();
  return (
    <DataTable
      caption="Import history"
      rows={result.items}
      getRowId={(b) => b.id}
      columns={[
        {
          id: "file",
          header: "File",
          primary: true,
          cell: (b) => (
            <span className="block min-w-0">
              <Link href={importBatchHref(b.id)} className={`${LINK} break-all`}>
                {b.fileName}
              </Link>
              <span className="block text-xs text-muted-foreground">{IMPORT_KIND_LABELS[b.kind]}</span>
            </span>
          ),
        },
        {
          id: "rows",
          header: "Rows",
          cell: (b) => (
            <span className="block">
              {b.createdCount.toLocaleString("en-IN")} added of {b.totalRows.toLocaleString("en-IN")}
              <span className="block text-xs text-muted-foreground">
                {b.skippedCount.toLocaleString("en-IN")} skipped, {b.errorCount.toLocaleString("en-IN")} with problems
              </span>
            </span>
          ),
        },
        {
          id: "by",
          header: "By",
          hideOnMobile: true,
          cell: (b) => (
            <span className="block">
              {b.createdByName ?? "Former staff"}
              <span className="block text-xs text-muted-foreground">
                <DateText value={b.createdAt} mode="datetime" timeZone={timeZone} />
              </span>
            </span>
          ),
        },
        { id: "status", header: "Status", cell: (b) => <ImportBatchStatus batch={b} timeZone={timeZone} /> },
        {
          id: "actions",
          header: "Actions",
          cell: (b) =>
            undoable(b) ? (
              <span className="block space-y-1">
                <UndoImportButton batchId={b.id} fileName={b.fileName} created={b.createdCount} />
                <span className="block text-xs text-muted-foreground">
                  Until <DateText value={undoUntil(b)} mode="datetime" timeZone={timeZone} />
                </span>
              </span>
            ) : (
              <span className="text-muted-foreground">None</span>
            ),
        },
      ]}
      empty={<EmptyState icon={<History aria-hidden="true" />} title="No imports yet" description="Files you import from this page are listed here, with what each one added." />}
      footer={<Pagination pathname={IMPORT_CENTRE_PATH} searchParams={searchParams} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="imports" />}
    />
  );
}
