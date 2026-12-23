import type { NextRequest } from "next/server";

import { exportFilename, xlsxResponse } from "@/lib/xlsx-export";
import { importProblemsFile } from "@/modules/imports/service";

import { importErrorResponse, readImportRequest } from "../_lib/upload";

/**
 * POST /admin/imports/errors — multipart `file` (.xlsx) and `kind`: the problem rows of the file as an Excel download
 * with a Problem column. The browser sends the same file again (it was never stored); nothing is written. Same-origin,
 * the kind's permission and switch.
 */
export const maxDuration = 60;

export async function POST(request: NextRequest): Promise<Response> {
  const req = await readImportRequest(request);
  if (req instanceof Response) return req;
  try {
    const { bytes } = await importProblemsFile(req.ctx, req.input.kind, req.upload);
    return xlsxResponse(bytes, exportFilename(`${req.input.kind}-import-rows-to-fix`));
  } catch (error) {
    return importErrorResponse(error, "errors download");
  }
}
