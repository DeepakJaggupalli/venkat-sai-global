import { z } from "zod";

import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { isSameOrigin } from "@/lib/request";
import { getLocale } from "@/i18n/server";
import type { CandidateSession } from "@/modules/candidates/types";
import { documentsT } from "@/modules/document-requests/i18n";
import { uploadFromPortal } from "@/modules/document-requests/service";
import { readUploadForm, UPLOAD_BODY_LIMIT, uploadErrorResponse, uploadFields, uploadJson } from "@/modules/document-requests/upload-http";
import { featureOff } from "@/modules/settings/feature-gate";

import { requireConsentedCandidate } from "../../_lib/guard";

/**
 * POST /talent/document-requests/upload: one file for one item, from the signed-in People Portal account (multipart:
 * `requestId`, `kind` = the item id, `file`). It collects documents, so it has the age gate of every People Portal
 * action that collects data (requireConsentedCandidate: a date of birth recorded, guardian consent for a minor). The
 * request is checked against the session (own profile, or a CV with the account's verified phone; never for minors),
 * never trusted from the form alone. Same-origin only.
 */
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  if (await featureOff("ops.document_requests")) return new Response("Not found", { status: 404 });
  const t = documentsT(await getLocale());
  let session: CandidateSession;
  try {
    session = await requireConsentedCandidate();
  } catch (error) {
    if (error instanceof ActionError) return uploadJson(403, { ok: false, error: t("errors.finishSetup"), code: error.code });
    throw error;
  }
  if (!isSameOrigin(request)) return uploadJson(403, { ok: false, error: t("errors.failed"), code: "csrf" });
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > UPLOAD_BODY_LIMIT) return uploadErrorResponse(new ActionError("errors.tooLarge", { code: "too_large" }), t);
  const form = await readUploadForm(request);
  if (!form) return uploadJson(400, { ok: false, error: t("errors.failed"), code: "bad_request" });

  try {
    const requestId = z.uuid().safeParse(form.get("requestId"));
    const { itemId, upload } = await uploadFields(form);
    if (!requestId.success) throw new ActionError("errors.linkExpired", { code: "link_expired" });
    if (!itemId) throw new ActionError("errors.unknownItem", { code: "not_found" });
    return uploadJson(200, { ok: true, data: await uploadFromPortal(session, { requestId: requestId.data.toLowerCase(), itemId, upload }) });
  } catch (error) {
    if (error instanceof ActionError) return uploadErrorResponse(error, t);
    logger.error("Document request portal upload failed", { errorName: error instanceof Error ? error.name : typeof error });
    return uploadJson(500, { ok: false, error: t("errors.failed"), code: "server_error" });
  }
}
