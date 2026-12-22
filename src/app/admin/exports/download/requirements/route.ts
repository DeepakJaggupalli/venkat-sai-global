import type { NextRequest } from "next/server";

import { EXPORT_LISTS, listPermission } from "@/modules/exports/centre";
import { staffExport } from "@/modules/exports/http";
import { parseRequirementExportFilters, requirementExportSheet } from "@/modules/exports/lists/requirements";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /admin/exports/download/requirements?<requirement list filters> — workforce requirements as Excel or CSV
 * (export centre only: exports.list_requirements; requirements.view). No internal notes or contact details; logged
 * by staffExport.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const def = EXPORT_LISTS.requirements;
  if (await featureOff(def.feature)) return new Response("Not found", { status: 404 });
  const filters = parseRequirementExportFilters(request.nextUrl.searchParams);
  return staffExport({
    url: request.nextUrl,
    permission: listPermission(def),
    mode: def.mode,
    list: def.key,
    slug: "requirements",
    dataCategory: "business",
    build: (ctx) => requirementExportSheet(ctx, filters),
  });
}
