import { BarChart3 } from "lucide-react";
import type { Metadata } from "next";

import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { DateRangeFilter, FilterBar, FilterPendingRegion, FilterScope } from "@/components/shared/filters";
import { formatIsoDateLabel } from "@/components/shared/filters/date-range";
import { PageHeader } from "@/components/shared/page-header";
import { sp as pick, type SearchParams } from "@/lib/http";
import { venueNow } from "@/modules/bookings/rules";
import { BRANCH_SUMMARY_FEATURE, BRANCH_SUMMARY_VIEW, BRANCHES_PATH, branchAdminPath } from "@/modules/branches/labels";
import { branchSummary, type BranchSummaryRow } from "@/modules/branches/queries";
import { resolveSummaryRange } from "@/modules/branches/rules";
import { requireStaff } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Branch summary" };

const COUNT_COLUMNS = [
  { id: "datesHeld", header: "Dates held" },
  { id: "seatsBooked", header: "Seats booked" },
  { id: "seatsAttended", header: "Seats attended" },
  { id: "tokensServed", header: "Tokens served" },
  { id: "cvs", header: "CVs received" },
] as const satisfies readonly { id: keyof BranchSummaryRow; header: string }[];

/**
 * /admin/branches/summary (dashboard.view, reports.branch_summary): counts per branch for a period, India calendar
 * days. Counts only, never names. Records without a branch are shown as "Not set".
 */
export default async function BranchSummaryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff(BRANCH_SUMMARY_VIEW);
  await requireFeature(BRANCH_SUMMARY_FEATURE);
  const sp = await searchParams;
  const range = resolveSummaryRange({ from: pick(sp, "from"), to: pick(sp, "to") }, await getSetting("branches.summary_days"), venueNow().date);
  const rows = await branchSummary(ctx, range);
  const totals = Object.fromEntries(COUNT_COLUMNS.map((c) => [c.id, rows.reduce((sum, r) => sum + r[c.id], 0)])) as Record<(typeof COUNT_COLUMNS)[number]["id"], number>;
  const period = `${formatIsoDateLabel(range.from)} to ${formatIsoDateLabel(range.to)}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Branch summary"
        description="What each branch did in a period: test and training dates held, seats booked and attended on those dates, people served from token queues and CVs received."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Branches", href: BRANCHES_PATH }, { label: "Summary" }]}
      />

      <FilterScope>
        <div className="space-y-4">
          <FilterBar label="Choose the period" paramKeys={["from", "to"]}>
            <DateRangeFilter label="Period" emptyLabel={`Last ${range.days} days`} />
          </FilterBar>
          <FilterPendingRegion>
            <DataTable
              caption={`Counts per branch, ${period}`}
              captionVisible
              rows={rows}
              getRowId={(r) => r.branchId ?? "not-set"}
              rowLink={(r) => (r.branchId ? { href: branchAdminPath(r.branchId), label: `Open ${r.label}` } : null)}
              columns={[
                { id: "branch", header: "Branch", primary: true, cell: (r) => <span className={r.branchId ? "font-medium text-foreground" : "text-muted-foreground"}>{r.label}</span> },
                ...COUNT_COLUMNS.map((c) => ({ id: c.id, header: c.header, align: "right" as const, cell: (r: BranchSummaryRow) => <span className="tabular-nums">{r[c.id]}</span> })),
              ]}
              empty={<EmptyState icon={<BarChart3 />} title="No branches yet" description="Add our offices on Branches. Until then there is nothing to count per branch." size="sm" />}
              footer={
                rows.length > 1 ? (
                  <p className="text-sm text-muted-foreground" data-testid="branch-summary-totals">
                    All branches: {totals.datesHeld} dates, {totals.seatsBooked} seats booked, {totals.seatsAttended} attended, {totals.tokensServed} tokens served, {totals.cvs} CVs.
                  </p>
                ) : undefined
              }
            />
          </FilterPendingRegion>
        </div>
      </FilterScope>

      <p className="text-xs text-muted-foreground">
        Dates and token queues count by their own day; CVs by the day they arrived. Cancelled dates and cancelled bookings are not counted, and merged CVs count once. A record
        counts for the branch it carries now.
      </p>
    </div>
  );
}
