import "server-only";

import type { NextRequest } from "next/server";

import { ActionError, type ActionResult } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { isSameOrigin } from "@/lib/request";
import { getStaffContext, staffCan, type StaffContext } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { IMPORT_KIND_FEATURE, IMPORT_KIND_PERMISSION, IMPORT_MAX_BYTES } from "@/modules/imports/fields";
import { importRequestSchema, type ImportRequestInput } from "@/modules/imports/schemas";
import type { ImportUpload } from "@/modules/imports/service";
import { featureOff } from "@/modules/settings/feature-gate";

/** Body limit: the file plus room for the multipart wrapping and the small form fields. */
const BODY_LIMIT = IMPORT_MAX_BYTES + 128 * 1024;

export function json<T>(status: number, result: ActionResult<T>): Response {
  return Response.json(result, { status, headers: { "Cache-Control": "no-store" } });
}

/** keepRows may arrive repeated or comma separated. */
function keepRowsOf(form: FormData): string[] {
  return form
    .getAll("keepRows")
    .flatMap((v) => (typeof v === "string" ? v.split(",") : []))
    .map((v) => v.trim())
    .filter(Boolean);
}

/**
 * Common start of the import POST handlers: same-origin, staff, two-factor rule, form fields (zod), the switches
 * admin.import_centre and the kind's (404 while off), the kind's permission, the size limit, then the file read into
 * memory (never stored). Returns a JSON error Response when the request cannot go on.
 */
export async function readImportRequest(request: NextRequest): Promise<{ ctx: StaffContext; upload: ImportUpload; input: ImportRequestInput } | Response> {
  if (!isSameOrigin(request)) return json(403, { ok: false, error: "Cross-site request blocked.", code: "csrf" });
  const ctx = await getStaffContext();
  if (!ctx) return json(401, { ok: false, error: "Sign in as staff to import files.", code: "unauthenticated" });
  if (await staffTwoFactorMissing(ctx)) return json(403, { ok: false, error: STAFF_TWO_FACTOR_MESSAGE, code: "two_factor_required" });
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > BODY_LIMIT) return json(413, { ok: false, error: "The file is larger than 4 MB. Split it into smaller files.", code: "too_large" });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json(400, { ok: false, error: "The file could not be read. Please try again.", code: "bad_request" });
  }
  const hash = form.get("fileHash");
  const parsed = importRequestSchema.safeParse({ kind: form.get("kind") ?? undefined, fileHash: typeof hash === "string" && hash ? hash : undefined, keepRows: keepRowsOf(form) });
  if (!parsed.success) return json(400, { ok: false, error: "Please choose what the file holds and try again.", code: "bad_request" });
  const { kind } = parsed.data;
  if (await featureOff("admin.import_centre", IMPORT_KIND_FEATURE[kind])) return json(404, { ok: false, error: "This import is switched off.", code: "feature_off" });
  if (!staffCan(ctx, IMPORT_KIND_PERMISSION[kind])) return json(403, { ok: false, error: "You do not have permission to import this kind of file.", code: "forbidden" });

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return json(400, { ok: false, error: "Choose your Excel file.", fieldErrors: { file: ["Choose your Excel file"] }, code: "invalid_file" });
  if (file.size > IMPORT_MAX_BYTES) return json(413, { ok: false, error: "The file is larger than 4 MB. Split it into smaller files.", code: "too_large" });
  return { ctx, input: parsed.data, upload: { data: new Uint8Array(await file.arrayBuffer()), name: file.name } };
}

/** Expected failures → 4xx with the message; anything else is logged without personal data. */
export function importErrorResponse(error: unknown, what: string): Response {
  if (error instanceof ActionError) {
    const status = error.code === "forbidden" ? 403 : error.code === "rate_limited" ? 429 : error.code === "feature_off" ? 404 : 400;
    return json(status, { ok: false, error: error.message, fieldErrors: error.fieldErrors, code: error.code });
  }
  logger.error(`Import centre ${what} failed`, { errorName: error instanceof Error ? error.name : typeof error });
  return json(500, { ok: false, error: "Something went wrong while reading the file. Please try again.", code: "server_error" });
}
