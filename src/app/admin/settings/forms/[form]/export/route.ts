import type { NextRequest } from "next/server";

import { formatExportDateTime, type XlsxColumn } from "@/lib/xlsx-export";
import { EXPORT_FETCH_LIMIT, staffExport } from "@/modules/exports/http";
import { answeredRecords, customAnswerColumns, type AnsweredRecord } from "@/modules/form-fields/queries";
import { CUSTOM_FIELD_FORM_LABELS } from "@/modules/form-fields/schemas";
import { featureOff } from "@/modules/settings/feature-gate";

import { FORM_DOWNLOAD_PERMISSION } from "../../_components/paths";

/**
 * GET /admin/settings/forms/<requirement|callback>/export — Excel download of the answers to the extra questions:
 * reference, date received and one column per question with "Include in downloads" (forms.custom_fields and
 * forms.custom_fields_export). Only records with answers. Permission as the records' own list: requirements.view or
 * candidates.manage. CV answers are columns of the CV submissions download. Logged by the exports module.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ form: string }> }): Promise<Response> {
  const { form } = await params;
  if (form !== "requirement" && form !== "callback") return new Response("Not found.", { status: 404 });
  // Call-back requests are open to staff only while their own module is on (as on the Call-backs pages).
  if (await featureOff("forms.custom_fields", "forms.custom_fields_export", ...(form === "callback" ? (["site.callbacks"] as const) : []))) return new Response("Not found.", { status: 404 });
  return staffExport<AnsweredRecord>({
    permission: FORM_DOWNLOAD_PERMISSION[form],
    list: `${form}_form_answers`,
    slug: `${form}-form-answers`,
    dataCategory: "form_answers",
    build: async () => {
      const { rows, total } = await answeredRecords(form, EXPORT_FETCH_LIMIT);
      const columns: XlsxColumn<AnsweredRecord>[] = [
        { header: "Reference", value: (r) => r.code },
        { header: "Received on", value: (r) => formatExportDateTime(r.createdAt) },
        ...(await customAnswerColumns(form, rows, (r) => r.answers)),
      ];
      return { title: `Answers to extra questions: ${CUSTOM_FIELD_FORM_LABELS[form]}`, filters: [], rows, total, columns };
    },
  });
}
