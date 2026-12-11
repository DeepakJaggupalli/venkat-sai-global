import { Gauge } from "lucide-react";
import type { Metadata } from "next";

import { RuleDetails } from "@/components/admin/employer-scorecard/rule-details";
import { SignalBadge } from "@/components/admin/employer-scorecard/signal-badge";
import { WatchBadge } from "@/components/admin/employer-watch/watch-badge";
import { Callout } from "@/components/shared/callout";
import { DataTable, parseSort, type DataTableColumn } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterPendingRegion, FilterScope, SearchInput } from "@/components/shared/filters";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { StatusBadge } from "@/components/shared/status-badge";
import { env } from "@/lib/env";
import { parsePage, sp, withParams, type SearchParams } from "@/lib/http";
import { EMPLOYER_SCORECARD_PATH, SCORECARD_LIMITS, SCORECARD_SORTS, SCORECARD_TAB_LABELS, SCORECARD_TABS, type ScorecardTab } from "@/modules/employer-scorecard/constants";
import { employerScorecardHref } from "@/modules/employer-scorecard/links";
import { listEmployerScorecards } from "@/modules/employer-scorecard/queries";
import { SCORECARD_SEARCH_MAX, scorecardListSchema } from "@/modules/employer-scorecard/schemas";
import type { ScorecardListRow } from "@/modules/employer-scorecard/types";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { EMPLOYER_KIND_LABELS } from "@/modules/organizations/employer-kind";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Employer scorecards" };

const EMPTY: Record<ScorecardTab, { title: string; description: string }> = {
  all: { title: "No employers yet", description: "Employer organisations (companies and travel agencies) appear here once they are added." },
  concern: { title: "No employer is a Concern", description: "Employers whose records reach a Concern limit appear here. Open How the signal is worked out for the limits." },
  watch: { title: "No employer is on Watch", description: "Employers whose records reach a Watch limit appear here." },
  good: { title: "No employer is Good yet", description: "Employers we placed workers with, and whose records reach no limit, appear here." },
  no_history: { title: "Every employer has history", description: "Employers we have not placed a worker with yet appear here." },
};

/**
 * Employer scorecards (orgs.view or candidates.manage): every employer with its Good, Watch, Concern or Not enough
 * history signal, worked out live from our own records. Internal only. Sorted by signal (Concern first) by default.
 */
export default async function EmployerScorecardsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff(["orgs.view", "candidates.manage"], "any");
  await requireFeature("ops.employer_scorecard");
  const params = await searchParams;
  const filters = scorecardListSchema.parse({ tab: sp(params, "tab"), q: sp(params, "q") });
  const sort = parseSort(params, SCORECARD_SORTS, { by: "signal", dir: "desc" });
  const page = parsePage(params, { defaultSize: SCORECARD_LIMITS.pageSize, maxSize: SCORECARD_LIMITS.maxPageSize });
  const list = await listEmployerScorecards(ctx, { tab: filters.tab, q: filters.q, sort, page });
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const months = list.thresholds.lookbackMonths;
  const tabHref = (tab: ScorecardTab) => withParams(EMPLOYER_SCORECARD_PATH, params, { tab: tab === "all" ? null : tab, page: null });

  const columns: DataTableColumn<ScorecardListRow>[] = [
    {
      id: "name",
      header: "Employer",
      primary: true,
      sortKey: true,
      cell: (r) => (
        <span className="block min-w-0">
          <span className="font-medium text-foreground">{r.name}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {[EMPLOYER_KIND_LABELS[r.employerKind ?? "direct_company"], r.countryCode].filter(Boolean).join(" · ")}
            {r.status === "suspended" ? (
              <StatusBadge size="sm" tone="neutral">
                Suspended
              </StatusBadge>
            ) : null}
          </span>
        </span>
      ),
    },
    {
      id: "signal",
      header: "Signal",
      sortKey: true,
      className: "max-w-sm",
      cell: (r) => (
        <span className="block space-y-1">
          <SignalBadge signal={r.signal} size="sm" />
          <span className="block text-xs whitespace-normal text-muted-foreground">{r.firstReason}</span>
        </span>
      ),
    },
    {
      id: "placed",
      header: "Workers placed",
      sortKey: true,
      align: "right",
      cell: (r) => (
        <span className="block">
          {r.placedTotal}
          <span className="block text-xs text-muted-foreground">{r.placedThisYear} this year</span>
        </span>
      ),
    },
    { id: "lastPlaced", header: "Last placed", sortKey: true, cell: (r) => (r.lastPlacedAt ? <DateText value={r.lastPlacedAt} timeZone={timeZone} /> : null) },
    { id: "problems", header: `Workers with problems (last ${months} months)`, sortKey: true, align: "right", cell: (r) => r.problemWorkers },
    ...(list.sources.watch ? [{ id: "watch", header: "Watch list", cell: (r: ScorecardListRow) => (r.watchLevel ? <WatchBadge level={r.watchLevel} /> : null) }] : []),
    { id: "overdue", header: "Oldest unpaid invoice", align: "right", cell: (r) => (r.oldestOverdueDays ? `${r.oldestOverdueDays} ${r.oldestOverdueDays === 1 ? "day" : "days"} past due` : null) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employer scorecards"
        description="Every employer with a Good, Watch or Concern signal from our own records only: workers placed, workers' problems, the watch list and invoices. A prompt to look closer, not a decision. Internal: never share it with employers, partners or workers."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Employer scorecards" }]}
      />
      <LinkTabs label="Scorecard views" items={SCORECARD_TABS.map((t) => ({ href: tabHref(t), label: SCORECARD_TAB_LABELS[t], count: list.counts[t] }))} activeHref={tabHref(filters.tab)} />
      {list.truncated ? (
        <Callout tone="warning" title="Not every employer is listed">
          Only the first {SCORECARD_LIMITS.employers.toLocaleString("en-IN")} employers by name are worked out. Search by name to find the others.
        </Callout>
      ) : null}
      <FilterScope>
        <div className="space-y-4">
          <FilterBar label="Search employers" paramKeys={["q"]} search={<SearchInput label="Search employers" placeholder="Employer name" maxLength={SCORECARD_SEARCH_MAX} />} />
          <p className="text-sm text-muted-foreground">
            Problems and late payments count from <DateText value={list.since} timeZone={timeZone} /> (the last {months} months). Older records still show on each scorecard.
          </p>
          <FilterPendingRegion>
            <DataTable
              caption="Employers and their signals"
              rows={list.page.items}
              getRowId={(r) => r.id}
              rowLink={(r) => ({ href: employerScorecardHref(r.id), label: `Open the scorecard of ${r.name}` })}
              sort={{ by: sort.by, dir: sort.dir, pathname: EMPLOYER_SCORECARD_PATH, searchParams: params }}
              columns={columns}
              empty={
                filters.q ? (
                  <EmptyState icon={<Gauge />} title="No employers match" description="Try another name, or clear the search." />
                ) : (
                  <EmptyState icon={<Gauge />} title={EMPTY[filters.tab].title} description={EMPTY[filters.tab].description} />
                )
              }
              footer={
                list.page.pageCount > 1 ? (
                  <Pagination
                    pathname={EMPLOYER_SCORECARD_PATH}
                    searchParams={params}
                    page={list.page.page}
                    pageCount={list.page.pageCount}
                    total={list.page.total}
                    pageSize={list.page.pageSize}
                    itemLabel="employers"
                  />
                ) : undefined
              }
            />
          </FilterPendingRegion>
        </div>
      </FilterScope>
      <RuleDetails thresholds={list.thresholds} sources={list.sources} canOpenSettings={staffCan(ctx, "settings.view")} />
    </div>
  );
}
