import type { NextRequest } from "next/server";

import { EXPORT_LISTS, listPermission } from "@/modules/exports/centre";
import { staffExport } from "@/modules/exports/http";
import { auditLogExportSheet, parseAuditLogExportFilters } from "@/modules/exports/lists/audit-log";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /admin/exports/download/audit-log?log=audit|security|data-access&<the log page's filters> — one of the three
 * logs as Excel or CSV (export centre only: exports.list_audit_log; audit.view). Details as JSON text; logged by
 * staffExport. The log pages' own CSV download is unchanged.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const def = EXPORT_LISTS.audit_log;
  if (await featureOff(def.feature)) return new Response("Not found", { status: 404 });
  const parsed = parseAuditLogExportFilters(request.nextUrl.searchParams);
  if (!parsed.ok) return parsed.response;
  return staffExport({
    url: request.nextUrl,
    permission: listPermission(def),
    mode: def.mode,
    list: def.key,
    slug: `${parsed.filters.log}-log`,
    dataCategory: "identity",
    build: (ctx) => auditLogExportSheet(ctx, parsed.filters),
  });
}
