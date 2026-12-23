import type { NextRequest } from "next/server";

import { EXPORT_LISTS, listPermission } from "@/modules/exports/centre";
import { staffExport } from "@/modules/exports/http";
import { bookingExportFiltersSchema, bookingExportSheet } from "@/modules/exports/lists/bookings";
import { parseExportFilters } from "@/modules/exports/lists/filters";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /admin/exports/download/bookings?slot&kind&status&from&to&q — test, training and interview day bookings as Excel
 * or CSV (export centre only: exports.list_bookings; BOOKINGS_PERMISSION). Phone numbers and emails masked without
 * candidates.view_contact; no staff notes; logged by staffExport. The per-date download on a booking page is unchanged.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const def = EXPORT_LISTS.bookings;
  if (await featureOff(def.feature)) return new Response("Not found", { status: 404 });
  const parsed = parseExportFilters(bookingExportFiltersSchema, request.nextUrl.searchParams, def.filterKeys);
  if (!parsed.ok) return parsed.response;
  return staffExport({
    url: request.nextUrl,
    permission: listPermission(def),
    mode: def.mode,
    list: def.key,
    slug: "bookings",
    dataCategory: "contact",
    build: (ctx) => bookingExportSheet(ctx, parsed.filters),
  });
}
