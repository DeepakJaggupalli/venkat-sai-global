import type { NextRequest } from "next/server";

import { EXPORT_LISTS, listPermission } from "@/modules/exports/centre";
import { staffExport } from "@/modules/exports/http";
import { parseExportFilters } from "@/modules/exports/lists/filters";
import { trainingBatchExportFiltersSchema, trainingBatchExportSheet } from "@/modules/exports/lists/training-batches";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /admin/exports/download/training-batches?batch&course&status — training batch enrolments as Excel or CSV
 * (export centre only: exports.list_training_batches under admin.training; training.view or training.manage). Phone
 * and passport masked as the other candidate lists; logged by staffExport. The per-batch download is unchanged.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const def = EXPORT_LISTS.training_batches;
  if (await featureOff(def.feature)) return new Response("Not found", { status: 404 });
  const parsed = parseExportFilters(trainingBatchExportFiltersSchema, request.nextUrl.searchParams, def.filterKeys);
  if (!parsed.ok) return parsed.response;
  return staffExport({
    url: request.nextUrl,
    permission: listPermission(def),
    mode: def.mode,
    list: def.key,
    slug: "training-enrolments",
    dataCategory: "contact",
    build: (ctx) => trainingBatchExportSheet(ctx, parsed.filters),
  });
}
