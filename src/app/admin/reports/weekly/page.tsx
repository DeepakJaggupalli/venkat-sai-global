import { Download } from "lucide-react";
import type { Metadata } from "next";

import { PeriodHeading, PeriodNav } from "@/components/admin/owner-report/period-nav";
import { PrintReportButton } from "@/components/admin/owner-report/print-button";
import { ReportSectionCard } from "@/components/admin/owner-report/report-section";
import { EmptyState } from "@/components/dashboard";
import { PageHeader } from "@/components/shared/page-header";
import type { ActionSlot } from "@/components/shared/types";
import { Button } from "@/components/ui/button";
import type { SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { reportHref, reportParamsSchema, reportRange } from "@/modules/owner-report/periods";
import { getOwnerReport } from "@/modules/owner-report/queries";
import { OWNER_REPORT_EMAIL_PATH, OWNER_REPORT_PDF_PATH, OWNER_REPORT_PERMISSION, OWNER_REPORT_SETTINGS_PERMISSION } from "@/modules/owner-report/schemas";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { STAFF_PERFORMANCE_PATH } from "@/modules/staff-performance/metrics";

export const metadata: Metadata = { title: "Weekly report" };

/** Only the report is printed (the Command Centre shell, the header and the period controls are hidden on paper). */
const PRINT_CSS = `@media print {
  @page { size: A4; margin: 12mm; }
  body * { visibility: hidden !important; }
  #owner-report, #owner-report * { visibility: visible !important; }
  #owner-report { position: absolute; left: 0; top: 0; width: 100%; }
  #owner-report section, #owner-report tr { break-inside: avoid; }
  #owner-report a { color: inherit !important; text-decoration: none !important; }
}`;

/**
 * Owner weekly report: a calendar week (Monday to Sunday, India time) or month, each figure next to the period before.
 * dashboard.view; each section also needs the permission of the list it counts, and switched-off features are left out.
 */
export default async function OwnerWeeklyReportPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("reports.owner_weekly");
  const ctx = await requireStaff(OWNER_REPORT_PERMISSION);
  const params = reportParamsSchema.parse(await searchParams);
  const now = new Date();
  const range = reportRange(params.period, params.start, now);
  const report = await getOwnerReport(ctx, range, now);

  const actions: ActionSlot[] = [
    // A plain download link, not a Next <Link>: prefetch or client navigation would run the PDF route (audit row, rate limit).
    <Button key="pdf" asChild>
      <a href={reportHref(OWNER_REPORT_PDF_PATH, range.kind, range.startDay)} download rel="nofollow" data-testid="report-pdf">
        <Download aria-hidden="true" />
        Download PDF
      </a>
    </Button>,
    <PrintReportButton key="print" />,
  ];
  if (staffCan(ctx, OWNER_REPORT_SETTINGS_PERMISSION)) actions.push({ label: "Email settings", href: OWNER_REPORT_EMAIL_PATH, variant: "outline" });
  if (staffCan(ctx, "tasks.team") && (await featureOn("reports.staff_performance"))) actions.push({ label: "Staff performance", href: STAFF_PERFORMANCE_PATH, variant: "outline" });
  if (await featureOn("admin.owner_overview")) actions.push({ label: "Owner overview", href: "/admin/overview", variant: "outline" });

  return (
    <div className="space-y-6">
      <style>{PRINT_CSS}</style>
      <PageHeader
        title="Weekly report"
        description="A week or a month from our own records, each figure next to the same figure for the period before."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Weekly report" }]}
        actions={actions}
        className="print:hidden"
      />
      <PeriodNav range={range} />

      <div id="owner-report" className="space-y-6" data-testid="owner-report">
        <div className="space-y-1">
          <p className="hidden text-sm font-semibold print:block">{range.kind === "week" ? "Weekly report" : "Monthly report"}</p>
          <PeriodHeading range={range} />
          <p className="max-w-3xl text-sm text-muted-foreground">
            Numbers from our own records only. Each figure is compared with {range.prevLabel}. Money is shown per currency and never added together. Sections you
            cannot open and switched-off features are not shown.
          </p>
        </div>
        {report.sections.length ? (
          report.sections.map((section) => <ReportSectionCard key={section.key} section={section} range={range} />)
        ) : (
          <EmptyState
            title="Nothing to show"
            description="This report counts lists you cannot open, or their features are switched off. Ask an administrator if you need these figures."
          />
        )}
      </div>
    </div>
  );
}
