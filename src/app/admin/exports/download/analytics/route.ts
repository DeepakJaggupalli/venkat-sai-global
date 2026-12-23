import type { NextRequest } from "next/server";

import { EXPORT_LISTS, listPermission } from "@/modules/exports/centre";
import { staffExport } from "@/modules/exports/http";
import { analyticsExportFiltersSchema, analyticsExportSheet } from "@/modules/exports/lists/analytics";
import { parseExportFilters } from "@/modules/exports/lists/filters";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /admin/exports/download/analytics?dataset&range&from&to — website analytics (daily figures, events or visits)
 * as Excel or CSV (export centre only: exports.list_analytics under analytics.first_party; analytics.export).
 * Pseudonymous only; logged by staffExport. The analytics exports page's own CSV download is unchanged.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const def = EXPORT_LISTS.analytics;
  if (await featureOff(def.feature)) return new Response("Not found", { status: 404 });
  const parsed = parseExportFilters(analyticsExportFiltersSchema, request.nextUrl.searchParams, def.filterKeys);
  if (!parsed.ok) return parsed.response;
  return staffExport({
    url: request.nextUrl,
    permission: listPermission(def),
    mode: def.mode,
    list: def.key,
    slug: `analytics-${parsed.filters.dataset.replace(/_/g, "-")}`,
    dataCategory: "analytics",
    build: () => analyticsExportSheet(parsed.filters),
  });
}
