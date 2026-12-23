import type { NextRequest } from "next/server";

import { EXPORT_LISTS, listPermission } from "@/modules/exports/centre";
import { staffExport } from "@/modules/exports/http";
import { parseExportFilters } from "@/modules/exports/lists/filters";
import { officeExpenseExportFiltersSchema, officeExpenseExportSheet } from "@/modules/exports/lists/office-expenses";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /admin/exports/download/office-expenses?from&to — the office expense book's entries as Excel or CSV (export
 * centre only: exports.list_office_expenses under commercial.office_expenses and commercial.office_expenses_export;
 * owner only, OFFICE_EXPENSES_PERMISSION). Amounts next to their currency, never added across currencies; logged by
 * staffExport. The book's own download (with its monthly totals sheet) is unchanged.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const def = EXPORT_LISTS.office_expenses;
  if (await featureOff(def.feature)) return new Response("Not found", { status: 404 });
  const parsed = parseExportFilters(officeExpenseExportFiltersSchema, request.nextUrl.searchParams, def.filterKeys);
  if (!parsed.ok) return parsed.response;
  return staffExport({
    url: request.nextUrl,
    permission: listPermission(def),
    mode: def.mode,
    list: def.key,
    slug: "office-expenses",
    dataCategory: "business",
    build: (ctx) => officeExpenseExportSheet(ctx, parsed.filters),
  });
}
