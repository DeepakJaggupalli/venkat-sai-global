import { History } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { DuplicateTabs } from "@/components/admin/duplicates/duplicate-tabs";
import { UndoMergeButton } from "@/components/admin/duplicates/undo-merge-button";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { StatusBadge } from "@/components/shared/status-badge";
import { parsePage, type SearchParams } from "@/lib/http";
import { listMerges, type MergeListItem } from "@/modules/duplicates/queries";
import { DUPLICATE_MERGES_PATH, DUPLICATES_PATH, MATCH_LABELS, MERGE_STATUS } from "@/modules/duplicates/rules";
import { requireStaff } from "@/modules/identity/authz";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

import { staffTimeZone } from "../../pipeline/_shared/server";

export const metadata: Metadata = { title: "Merge history" };

const LINK = "font-medium text-foreground underline-offset-4 hover:underline";

/**
 * Merge history (candidates.manage, ops.duplicate_finder): every CV merge, newest first, with what moved. Undo
 * (ops.duplicate_merge) shows while the undo window is open; a daily task marks older merges final.
 */
export default async function DuplicateMergesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("candidates.manage");
  await requireFeature("ops.duplicate_finder");
  const raw = await searchParams;
  const page = parsePage(raw, { defaultSize: 25, maxSize: 100 });
  const [result, on] = await Promise.all([listMerges(ctx, page), enabledFeatures()]);
  const canUndo = on.has("ops.duplicate_merge");
  const tz = staffTimeZone(ctx);
  // Decides which rows still offer Undo; the service checks the date again.
  const now = new Date();
  const undoable = (m: MergeListItem) => canUndo && m.status === "merged" && m.undoUntil.getTime() > now.getTime();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Duplicate CVs"
        description="Every merge of two CVs: which CV was kept, what moved, who merged it and until when it can be undone."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Duplicate CVs", href: DUPLICATES_PATH }, { label: "Merge history" }]}
      />
      <DuplicateTabs active="merges" />
      <DataTable
        caption="CV merges"
        rows={result.items}
        getRowId={(m) => m.id}
        columns={[
          {
            id: "kept",
            header: "Kept CV",
            primary: true,
            cell: (m) => (
              <span className="block min-w-0">
                <Link href={`/admin/cv-submissions/${m.keptId}`} className={LINK}>
                  {m.keptCode} · {m.keptName}
                </Link>
                <span className="block text-xs text-muted-foreground">
                  Merged{" "}
                  <Link href={`/admin/cv-submissions/${m.mergedId}`} className="underline underline-offset-4">
                    {m.mergedCode}
                  </Link>{" "}
                  · same {m.matchedOn.map((f) => MATCH_LABELS[f].toLowerCase()).join(", ")}
                </span>
              </span>
            ),
          },
          {
            id: "moved",
            header: "Moved",
            hideOnMobile: true,
            cell: (m) => (m.moved.length ? m.moved.map((x) => `${x.label} (${x.count})`).join(", ") : <span className="text-muted-foreground">No linked records</span>),
          },
          {
            id: "by",
            header: "By",
            hideOnMobile: true,
            cell: (m) => (
              <span className="block">
                {m.mergedByName ?? "Former staff"}, <DateText value={m.createdAt} mode="datetime" timeZone={tz} />
                {m.notes ? <span className="block text-xs text-muted-foreground">{m.notes}</span> : null}
                {m.undoneAt ? (
                  <span className="block text-xs text-muted-foreground">
                    Undone by {m.undoneByName ?? "former staff"}, <DateText value={m.undoneAt} mode="datetime" timeZone={tz} />
                  </span>
                ) : null}
              </span>
            ),
          },
          {
            id: "status",
            header: "Status",
            cell: (m) => (
              <span className="block space-y-1">
                <StatusBadge tone={MERGE_STATUS[m.status].tone} size="sm">
                  {MERGE_STATUS[m.status].label}
                </StatusBadge>
                {m.status === "merged" ? (
                  <span className="block text-xs text-muted-foreground">
                    Until <DateText value={m.undoUntil} mode="datetime" timeZone={tz} />
                  </span>
                ) : null}
              </span>
            ),
          },
          {
            id: "actions",
            header: "Actions",
            cell: (m) => (undoable(m) ? <UndoMergeButton mergeId={m.id} mergedCode={m.mergedCode} keptCode={m.keptCode} /> : <span className="text-muted-foreground">None</span>),
          },
        ]}
        empty={<EmptyState icon={<History aria-hidden="true" />} title="No merges yet" description="When two CVs of the same person are merged from Duplicate CVs, the merge is listed here." />}
        footer={<Pagination pathname={DUPLICATE_MERGES_PATH} searchParams={raw} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="merges" />}
      />
    </div>
  );
}
