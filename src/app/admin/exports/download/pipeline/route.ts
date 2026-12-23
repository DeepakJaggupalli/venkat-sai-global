import type { NextRequest } from "next/server";

import { EXPORT_LISTS, listPermission } from "@/modules/exports/centre";
import { staffExport } from "@/modules/exports/http";
import { parseExportFilters } from "@/modules/exports/lists/filters";
import { pipelineExportFiltersSchema, pipelineExportSheet } from "@/modules/exports/lists/pipeline";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /admin/exports/download/pipeline?requirement&column&q — the requirement pipeline boards as Excel or CSV (export
 * centre only: exports.list_pipeline under ops.requirement_pipeline; requirements.view + candidates.view). One
 * requirement's board, or every open requirement's; no contact details; logged by staffExport.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const def = EXPORT_LISTS.pipeline;
  if (await featureOff(def.feature)) return new Response("Not found", { status: 404 });
  const parsed = parseExportFilters(pipelineExportFiltersSchema, request.nextUrl.searchParams, def.filterKeys);
  if (!parsed.ok) return parsed.response;
  return staffExport({
    url: request.nextUrl,
    permission: listPermission(def),
    mode: def.mode,
    list: def.key,
    slug: "requirement-pipeline",
    dataCategory: "profile",
    build: (ctx) => pipelineExportSheet(ctx, parsed.filters),
  });
}
