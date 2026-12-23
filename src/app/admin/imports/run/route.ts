import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";

import { IMPORT_CENTRE_PATH, type ImportResult } from "@/modules/imports/fields";
import { runImport } from "@/modules/imports/service";

import { importErrorResponse, json, readImportRequest } from "../_lib/upload";

/**
 * POST /admin/imports/run — multipart `file` (.xlsx), `kind`, `fileHash` (from the check) and `keepRows` (possible
 * duplicates ticked to add anyway). Imports in one transaction and answers with the summary (ActionResult JSON).
 * Same-origin, the kind's permission and switch. The file is not kept.
 */
export const maxDuration = 60;

export async function POST(request: NextRequest): Promise<Response> {
  const req = await readImportRequest(request);
  if (req instanceof Response) return req;
  try {
    const result = await runImport(req.ctx, req.input.kind, req.upload, { keepRows: req.input.keepRows, expectedFileHash: req.input.fileHash ?? null });
    revalidatePath(IMPORT_CENTRE_PATH);
    revalidatePath(result.kind === "leads" ? "/admin/leads" : "/admin/requirements");
    revalidatePath("/admin");
    return json<ImportResult>(200, { ok: true, data: result, message: `${result.created} ${result.created === 1 ? "row" : "rows"} added` });
  } catch (error) {
    return importErrorResponse(error, "run");
  }
}
