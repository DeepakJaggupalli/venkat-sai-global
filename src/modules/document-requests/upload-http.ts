import "server-only";

import { z } from "zod";

import type { ActionError, ActionResult } from "@/lib/actions";
import type { TFunction } from "@/i18n/server";

import { UPLOAD_MAX_BYTES } from "./rules";
import type { RequestUpload } from "./service";

/**
 * Shared parts of the two upload routes (the signed link and the People Portal): body limit, multipart reading,
 * JSON answers for DocumentUploader and the translation of service errors (their messages are worker-documents keys).
 */

export const UPLOAD_BODY_LIMIT = UPLOAD_MAX_BYTES + 128 * 1024;

const STATUS: Record<string, number> = { link_expired: 410, rate_limited: 429, too_large: 413, invalid_state: 409, limit: 409, conflict: 409, not_found: 400, invalid: 400 };

export function uploadJson(status: number, result: ActionResult<{ itemId: string }>): Response {
  return Response.json(result, { status, headers: { "Cache-Control": "no-store" } });
}

/** A service error as JSON in the page language (anything that is not a worker message becomes "something went wrong"). */
export function uploadErrorResponse(error: ActionError, t: TFunction): Response {
  const message = error.message.startsWith("errors.") ? t(error.message, { mb: Math.floor(UPLOAD_MAX_BYTES / (1024 * 1024)) }) : t("errors.failed");
  return uploadJson(STATUS[error.code ?? ""] ?? 400, { ok: false, error: message, code: error.code });
}

/** The multipart body, or null when it cannot be read. */
export async function readUploadForm(request: Request): Promise<FormData | null> {
  try {
    return await request.formData();
  } catch {
    return null;
  }
}

/** The item id (`kind`, as DocumentUploader posts it) and the file; a malformed id is null. */
export async function uploadFields(form: FormData): Promise<{ itemId: string | null; upload: RequestUpload | null }> {
  const id = z.uuid().safeParse(form.get("kind"));
  const file = form.get("file");
  const upload = file instanceof File && file.size > 0 ? { data: new Uint8Array(await file.arrayBuffer()), name: file.name, type: file.type || null } : null;
  return { itemId: id.success ? id.data.toLowerCase() : null, upload };
}
