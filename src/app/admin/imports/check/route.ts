import type { NextRequest } from "next/server";

import type { ImportPreview } from "@/modules/imports/fields";
import { previewImport } from "@/modules/imports/service";

import { importErrorResponse, json, readImportRequest } from "../_lib/upload";

/**
 * POST /admin/imports/check — multipart `file` (.xlsx) and `kind` (leads / requirements). Reads and checks the file
 * and answers with the preview (ActionResult JSON). Nothing is written and the file is not kept. Same-origin, the
 * kind's permission and switch.
 */
export const maxDuration = 60;

export async function POST(request: NextRequest): Promise<Response> {
  const req = await readImportRequest(request);
  if (req instanceof Response) return req;
  try {
    const preview = await previewImport(req.ctx, req.input.kind, req.upload);
    return json<ImportPreview>(200, { ok: true, data: preview });
  } catch (error) {
    return importErrorResponse(error, "check");
  }
}
