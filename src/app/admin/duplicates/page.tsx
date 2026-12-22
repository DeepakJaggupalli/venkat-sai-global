import { Combine } from "lucide-react";
import type { Metadata } from "next";

import { DuplicateTabs } from "@/components/admin/duplicates/duplicate-tabs";
import { PairCard } from "@/components/admin/duplicates/pair-card";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { parsePage, type SearchParams } from "@/lib/http";
import { listDuplicateGroups } from "@/modules/duplicates/queries";
import { DUPLICATES_PATH } from "@/modules/duplicates/rules";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Duplicate CVs" };

/**
 * Duplicate CVs (candidates.manage, ops.duplicate_finder): pairs of Applicants and CVs that share a phone number, an
 * email or a passport, newest first, with masked contact details. Compare opens them side by side to keep apart or
 * merge. Pairs kept apart and merged CVs are not listed.
 */
export default async function DuplicatesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("candidates.manage");
  await requireFeature("ops.duplicate_finder");
  const raw = await searchParams;
  const page = parsePage(raw, { defaultSize: 20, maxSize: 50 });
  const result = await listDuplicateGroups(ctx, page);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Duplicate CVs"
        description="CVs that share a phone number, an email or a passport. Compare them side by side, then keep them apart or merge them. A merge can be undone for the days set in Settings."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Duplicate CVs" }]}
      />
      <DuplicateTabs active="finder" />
      {result.items.length ? (
        <>
          <ul className="space-y-4" aria-label="Possible duplicates">
            {result.items.map((pair) => (
              <PairCard key={`${pair.a.id}-${pair.b.id}`} pair={pair} />
            ))}
          </ul>
          <Pagination pathname={DUPLICATES_PATH} searchParams={raw} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="pairs" />
        </>
      ) : (
        <EmptyState
          icon={<Combine aria-hidden="true" />}
          title="No possible duplicates"
          description="No two CVs share a phone number, an email or a passport, apart from pairs already kept apart or merged."
        />
      )}
    </div>
  );
}
