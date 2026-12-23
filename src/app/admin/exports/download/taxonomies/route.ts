import type { NextRequest } from "next/server";

import { EXPORT_LISTS, listPermission } from "@/modules/exports/centre";
import { staffExport } from "@/modules/exports/http";
import { parseExportFilters } from "@/modules/exports/lists/filters";
import { taxonomyExportFiltersSchema, taxonomyExportSheet } from "@/modules/exports/lists/taxonomies";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /admin/exports/download/taxonomies?kind=<reference list> — one reference list of Settings as Excel or CSV
 * (export centre only: exports.list_taxonomies; settings.view). The import file's columns; reference data only;
 * logged by staffExport. The list's own CSV download in Settings is unchanged.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const def = EXPORT_LISTS.taxonomies;
  if (await featureOff(def.feature)) return new Response("Not found", { status: 404 });
  const parsed = parseExportFilters(taxonomyExportFiltersSchema, request.nextUrl.searchParams, def.filterKeys);
  if (!parsed.ok) return parsed.response;
  const { kind } = parsed.filters;
  return staffExport({
    url: request.nextUrl,
    permission: listPermission(def),
    mode: def.mode,
    list: def.key,
    slug: kind,
    dataCategory: "business",
    build: () => taxonomyExportSheet(kind),
  });
}
