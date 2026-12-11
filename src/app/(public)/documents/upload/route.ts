import type { NextRequest } from "next/server";

import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { getRequestMeta, isSameOrigin } from "@/lib/request";
import { documentsLocale, documentsT } from "@/modules/document-requests/i18n";
import { uploadFromLink } from "@/modules/document-requests/service";
import { readDocumentRequestToken } from "@/modules/document-requests/tokens";
import { readUploadForm, UPLOAD_BODY_LIMIT, uploadErrorResponse, uploadFields, uploadJson } from "@/modules/document-requests/upload-http";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * POST /documents/upload?lang=: one file for one item from the person's signed link (multipart: `token`, `kind` = the
 * item id, `file`). No account; same-origin only; the link, the item, the limits and the file checks are enforced by
 * the document-requests service. Answers ActionResult JSON with messages in the page language.
 */
export const maxDuration = 60;

export async function POST(request: NextRequest): Promise<Response> {
  if (await featureOff("ops.document_requests")) return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  const t = documentsT(documentsLocale(request.nextUrl.searchParams.get("lang")));
  if (!isSameOrigin(request)) return uploadJson(403, { ok: false, error: t("errors.failed"), code: "csrf" });
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > UPLOAD_BODY_LIMIT) return uploadErrorResponse(new ActionError("errors.tooLarge", { code: "too_large" }), t);
  const form = await readUploadForm(request);
  if (!form) return uploadJson(400, { ok: false, error: t("errors.failed"), code: "bad_request" });

  try {
    const token = form.get("token");
    const claims = typeof token === "string" ? readDocumentRequestToken(token) : null;
    const { itemId, upload } = await uploadFields(form);
    if (!itemId) throw new ActionError("errors.unknownItem", { code: "not_found" });
    const meta = await getRequestMeta();
    return uploadJson(200, { ok: true, data: await uploadFromLink({ claims, itemId, upload, ipHash: meta.ipHash }) });
  } catch (error) {
    if (error instanceof ActionError) return uploadErrorResponse(error, t);
    logger.error("Document request upload failed", { errorName: error instanceof Error ? error.name : typeof error });
    return uploadJson(500, { ok: false, error: t("errors.failed"), code: "server_error" });
  }
}
