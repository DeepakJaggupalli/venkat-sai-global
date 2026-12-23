import type { NextRequest } from "next/server";

import { EXPORT_LISTS, FORM_ENTRY_FEATURES, listPermission } from "@/modules/exports/centre";
import { staffExport } from "@/modules/exports/http";
import { parseExportFilters } from "@/modules/exports/lists/filters";
import { formEntryExportFiltersSchema, formEntryExportSheet } from "@/modules/exports/lists/form-entries";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /admin/exports/download/form-entries?form=requirement|callback — answers to the extra questions of one form as
 * Excel or CSV (export centre only: exports.list_form_entries under forms.custom_fields and
 * forms.custom_fields_export). The form's own switch (site.callbacks for call-back answers) and its records'
 * permission are checked again; logged by staffExport. The form's own download in Settings is unchanged.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const def = EXPORT_LISTS.form_entries;
  if (await featureOff(def.feature)) return new Response("Not found", { status: 404 });
  const parsed = parseExportFilters(formEntryExportFiltersSchema, request.nextUrl.searchParams, def.filterKeys);
  if (!parsed.ok) return parsed.response;
  const { form } = parsed.filters;
  const formFeature = FORM_ENTRY_FEATURES[form];
  if (formFeature && (await featureOff(formFeature))) return new Response("Not found", { status: 404 });
  return staffExport({
    url: request.nextUrl,
    permission: listPermission(def),
    mode: def.mode,
    list: def.key,
    slug: `${form}-form-answers`,
    dataCategory: "form_answers",
    build: (ctx) => formEntryExportSheet(ctx, form),
  });
}
