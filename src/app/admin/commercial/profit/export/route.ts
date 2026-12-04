import { NextResponse, type NextRequest } from "next/server";

import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { platformZone } from "@/modules/requirement-costs/access";
import { costLinesCsv, employerProfitCsv, requirementProfitCsv } from "@/modules/requirement-costs/csv";
import { COST_LINES_EXPORT_LIMIT, getEmployerProfitReport, getRequirementProfitReport, listCostLinesForExport, PROFIT_REPORT_ROW_LIMIT } from "@/modules/requirement-costs/queries";
import { REQUIREMENT_COSTS_FEATURE, REQUIREMENT_COSTS_READ } from "@/modules/requirement-costs/rules";
import { profitReportFiltersSchema } from "@/modules/requirement-costs/schemas";
import { featureOff } from "@/modules/settings/feature-gate";
import { todayInZone } from "@/modules/training/rules";

import { COMMERCIAL_AREA_PERMISSIONS } from "../../_lib/nav";

const FILE_SLUGS = { requirements: "profit-by-requirement", employers: "profit-by-employer", costs: "cost-lines" } as const;

/**
 * CSV of the Costs and profit report for the view and filters on screen. Same access as the report page:
 * commercial.reports inside the Revenue & billing area (route handlers skip the area's layout, so it is checked here).
 * Rate limited, never cached, and the export itself is audited (filters without the search text, which may name a
 * person). A file cut at its row limit ends with a row saying so and carries X-Export-Truncated: 1.
 */
export async function GET(request: NextRequest) {
  const ctx = await getStaffContext();
  if (!ctx) return new NextResponse("Sign in as staff to export.", { status: 401 });
  const canRead = staffCan(ctx, REQUIREMENT_COSTS_READ) && staffCan(ctx, COMMERCIAL_AREA_PERMISSIONS, "any");
  if (!canRead) return new NextResponse("You do not have permission to export revenue reports.", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new NextResponse(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  if (await featureOff(REQUIREMENT_COSTS_FEATURE)) return new NextResponse("Not found.", { status: 404 });
  const limit = await rateLimit(`admin:profit-export:${ctx.user.id}`, 20, 3600);
  if (!limit.allowed) return new NextResponse("Too many exports. Try again later.", { status: 429 });

  const filters = profitReportFiltersSchema.parse(Object.fromEntries(request.nextUrl.searchParams.entries()));
  const zone = platformZone();
  const period = { from: filters.from, to: filters.to };
  try {
    let csv: string;
    let rows: number;
    let truncated: boolean;
    if (filters.view === "costs") {
      const result = await listCostLinesForExport(ctx, filters);
      csv = costLinesCsv(result.items, zone, result.truncated ? COST_LINES_EXPORT_LIMIT : null);
      rows = result.items.length;
      truncated = result.truncated;
    } else if (filters.view === "employers") {
      const report = await getEmployerProfitReport(ctx, filters);
      csv = employerProfitCsv(report.rows, period, report.truncated ? PROFIT_REPORT_ROW_LIMIT : null);
      rows = report.rows.length;
      truncated = report.truncated;
    } else {
      const report = await getRequirementProfitReport(ctx, filters);
      csv = requirementProfitCsv(report.rows, period, report.truncated ? PROFIT_REPORT_ROW_LIMIT : null);
      rows = report.rows.length;
      truncated = report.truncated;
    }
    await audit({
      action: "requirement_costs.exported",
      entityType: "profit_report",
      entityId: filters.view,
      metadata: { view: filters.view, from: filters.from ?? null, to: filters.to ?? null, organizationId: filters.org ?? null, category: filters.category ?? null, searched: Boolean(filters.q), rows, truncated },
    });
    return new NextResponse(`﻿${csv}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="venkat-sai-${FILE_SLUGS[filters.view]}-${todayInZone(zone)}.csv"`,
        "Cache-Control": "private, no-store",
        "X-Export-Truncated": truncated ? "1" : "0",
      },
    });
  } catch (error) {
    logger.error("Costs and profit export failed", { error, view: filters.view });
    return new NextResponse("The export could not be created. Try again.", { status: 500 });
  }
}
