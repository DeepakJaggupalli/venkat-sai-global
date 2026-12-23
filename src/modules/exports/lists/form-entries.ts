import "server-only";

import { z } from "zod";

import { FORM_DOWNLOAD_PERMISSION } from "@/app/admin/settings/forms/_components/paths";
import { ActionError } from "@/lib/actions";
import { formatExportDateTime, type XlsxColumn } from "@/lib/xlsx-export";
import { answeredRecords, customAnswerColumns, type AnsweredRecord } from "@/modules/form-fields/queries";
import { CUSTOM_FIELD_FORM_LABELS } from "@/modules/form-fields/schemas";
import { staffCan, type StaffContext } from "@/modules/identity/authz";

import { FORM_ENTRY_FORMS, type FormEntryForm } from "../centre";
import { EXPORT_FETCH_LIMIT, type ExportSheet } from "../http";

import { FORM_ENTRY_EXPORT_HEADERS } from "./headers";

/**
 * Answers to the extra questions on the public forms as an export centre list (exports.list_form_entries under
 * forms.custom_fields and forms.custom_fields_export). `form` picks the form (the first by default; anything else
 * answers 400). Each form keeps its own records' permission (requirements.view or candidates.manage), checked here
 * again, and the route checks the form's own switch (site.callbacks for call-back answers). Same rows and columns as
 * the form's own download: records with answers, newest first, one column per question marked for downloads.
 */

export const formEntryExportFiltersSchema = z.object({ form: z.enum(FORM_ENTRY_FORMS).default(FORM_ENTRY_FORMS[0]) });
export type FormEntryExportFilters = z.output<typeof formEntryExportFiltersSchema>;

export async function formEntryExportSheet(ctx: StaffContext, form: FormEntryForm): Promise<ExportSheet<AnsweredRecord>> {
  if (!staffCan(ctx, FORM_DOWNLOAD_PERMISSION[form])) throw new ActionError("You do not have permission to download the answers of this form.", { code: "forbidden" });
  const { rows, total } = await answeredRecords(form, EXPORT_FETCH_LIMIT);
  const fixed: Record<(typeof FORM_ENTRY_EXPORT_HEADERS)[number], XlsxColumn<AnsweredRecord>["value"]> = {
    Reference: (r) => r.code,
    "Received on": (r) => formatExportDateTime(r.createdAt),
  };
  return {
    title: `Answers to extra questions: ${CUSTOM_FIELD_FORM_LABELS[form]}`,
    filters: [],
    filterValues: { form },
    rows,
    total,
    columns: [...FORM_ENTRY_EXPORT_HEADERS.map((header) => ({ header, value: fixed[header] })), ...(await customAnswerColumns(form, rows, (r) => r.answers))],
  };
}
