"use server";

import { revalidatePath } from "next/cache";

import { createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { IMPORT_CENTRE_PATH, importBatchHref } from "./fields";
import { undoImportSchema } from "./schemas";
import { undoImport } from "./service";

/**
 * Import centre actions. Checking and importing a file are route handlers (multipart uploads): see
 * src/app/admin/imports/{check,run,errors,template}. Undo checks the switches and the kind's permission again in the
 * service.
 */
export const undoImportAction = createFormAction(undoImportSchema, async ({ batchId }) => {
  const ctx = await requireStaff(["leads.manage", "requirements.manage"], "any");
  await assertFeature("admin.import_centre", "imports.undo");
  const result = await undoImport(ctx, batchId);
  revalidatePath(IMPORT_CENTRE_PATH);
  revalidatePath(importBatchHref(batchId));
  revalidatePath(result.kind === "leads" ? "/admin/leads" : "/admin/requirements");
  const kept = result.kept ? ` ${result.kept} kept because someone worked on ${result.kept === 1 ? "it" : "them"} since the import.` : "";
  return ok(undefined, `Import undone: ${result.removed} ${result.removed === 1 ? "record" : "records"} removed.${kept}`);
});
