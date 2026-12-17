import type { Metadata } from "next";

import { PrintReportButton } from "@/components/admin/owner-report/print-button";
import { StaffCountsGuide } from "@/components/admin/staff-performance/counts-guide";
import { StaffPeriodNav } from "@/components/admin/staff-performance/period-nav";
import { StaffPerformanceTable } from "@/components/admin/staff-performance/staff-table";
import { EmptyState } from "@/components/dashboard";
import { PageHeader } from "@/components/shared/page-header";
import type { ActionSlot } from "@/components/shared/types";
import type { SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { reportRange } from "@/modules/owner-report/periods";
import { OWNER_REPORT_PATH } from "@/modules/owner-report/schemas";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { hasAnyActivity, sortStaffRows, staffPerformanceParamsSchema, type StaffSortKey } from "@/modules/staff-performance/metrics";
import { getStaffPerformance } from "@/modules/staff-performance/queries";
import { logStaffPerformanceViewed } from "@/modules/staff-performance/service";

export const metadata: Metadata = { title: "Staff performance" };

/** Only the report is printed, on A4 landscape (the Command Centre shell, the header and the period controls are hidden). */
const PRINT_CSS = `@media print {
  @page { size: A4 landscape; margin: 10mm; }
  body * { visibility: hidden !important; }
  #staff-performance, #staff-performance * { visibility: visible !important; }
  #staff-performance { position: absolute; left: 0; top: 0; width: 100%; font-size: 10px; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  #staff-performance section, #staff-performance tr { break-inside: avoid; }
  #staff-performance a { color: inherit !important; text-decoration: none !important; }
}`;

/**
 * Staff performance: per active staff member, counts from our own records for a week or month (India time) next to the
 * period before. Managers only (tasks.team and dashboard.view). Switched-off features are left out; no ranks, no targets.
 */
export default async function StaffPerformancePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("reports.staff_performance");
  const ctx = await requireStaff(["tasks.team", "dashboard.view"]);
  const params = staffPerformanceParamsSchema.parse(await searchParams);
  const now = new Date();
  const range = reportRange(params.period, params.start, now);
  const [report, weeklyOn] = await Promise.all([getStaffPerformance(ctx, range, now), featureOn("reports.owner_weekly")]);
  await logStaffPerformanceViewed(ctx, range);

  // A sort key whose column is switched off falls back to the name.
  const by = params.sort === "name" || report.metrics.some((m) => m.key === params.sort) ? params.sort : "name";
  const sort: { by: StaffSortKey; dir: "asc" | "desc" } = { by, dir: by === params.sort ? params.dir : "asc" };
  const rows = sortStaffRows(report.rows, sort.by, sort.dir);
  const active = hasAnyActivity(
    rows,
    report.metrics.map((m) => m.key),
  );

  const actions: ActionSlot[] = [<PrintReportButton key="print" />];
  // dashboard.view (the weekly report's permission) is already required here.
  if (weeklyOn) actions.push({ label: "Weekly report", href: OWNER_REPORT_PATH, variant: "outline" });

  return (
    <div className="space-y-6">
      <style>{PRINT_CSS}</style>
      <PageHeader
        title="Staff performance"
        description="What each staff member did in a week or a month, from our own records, next to the same numbers for the period before."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Staff performance" }]}
        actions={actions}
        className="print:hidden"
      />
      <StaffPeriodNav range={range} sort={sort} />

      <div id="staff-performance" className="space-y-6" data-testid="staff-performance">
        <div className="space-y-1">
          <p className="hidden text-sm font-semibold print:block">Staff performance</p>
          <h2 className="font-heading text-xl font-bold text-foreground" data-testid="staff-performance-period">
            {range.label}
            {range.partial ? <span className="font-normal text-muted-foreground"> (so far)</span> : null}
          </h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Counts from our own records. They show activity, not the quality of anyone&apos;s work. Each cell shows {range.columns.current.toLowerCase()}, then{" "}
            {range.prevLabel} in brackets, and the change. Features that are switched off are not shown.
          </p>
        </div>
        {report.metrics.length && active ? (
          <StaffPerformanceTable range={range} metrics={report.metrics} rows={rows} linked={report.linked} sort={sort} />
        ) : (
          <EmptyState
            title="No activity recorded"
            description={`No staff member has work recorded for ${range.label} or ${range.prevLabel}, and no open task is overdue. Choose another period, or check back after the team has used the Command Centre.`}
          />
        )}
        <StaffCountsGuide metrics={report.metrics} />
      </div>
    </div>
  );
}
