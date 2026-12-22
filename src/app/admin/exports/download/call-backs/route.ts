import type { NextRequest } from "next/server";

import { EXPORT_LISTS, listPermission } from "@/modules/exports/centre";
import { staffExport } from "@/modules/exports/http";
import { callBackExportSheet, parseCallBackExportFilters } from "@/modules/exports/lists/call-backs";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /admin/exports/download/call-backs?status&topic&language&q — call-back requests as Excel or CSV (export centre
 * only: exports.list_call_backs with site.callbacks; candidates.manage). Phone numbers are masked without
 * candidates.view_contact; logged by staffExport.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const def = EXPORT_LISTS.call_backs;
  if (await featureOff(def.feature)) return new Response("Not found", { status: 404 });
  const filters = parseCallBackExportFilters(request.nextUrl.searchParams);
  return staffExport({
    url: request.nextUrl,
    permission: listPermission(def),
    mode: def.mode,
    list: def.key,
    slug: "call-backs",
    dataCategory: "contact",
    build: (ctx) => callBackExportSheet(ctx, filters),
  });
}
