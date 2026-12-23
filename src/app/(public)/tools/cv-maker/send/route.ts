import type { NextRequest } from "next/server";

import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { getRequestMeta, isSameOrigin } from "@/lib/request";
import { cvFormResponse, cvNotFound, declaredTooLarge } from "@/modules/cv-maker/http";
import { getCvMakerT } from "@/modules/cv-maker/i18n";
import { photoFromUpload } from "@/modules/cv-maker/photo";
import { readCvDetails, readCvSendFields, sendCvToOffice } from "@/modules/cv-maker/service";
import { getSetting } from "@/modules/settings";
import { featureOff, featureOn } from "@/modules/settings/feature-gate";
import { CV_MAKER_PATH } from "@/modules/worker-tools/registry";

/**
 * POST /tools/cv-maker/send (site.cv_maker + site.cv_maker_send): the same form plus trade, preferred country and the
 * consent tick. The PDF is made again here from the posted fields (never taken from the browser) and sent to the
 * office through the Send your CV service (honeypot, consent, rate limits, files and the cv.received alert apply).
 * Returns the CV reference (JSON for the enhanced form, otherwise a redirect back with `sent=<reference>`).
 */
export const maxDuration = 60;

export async function POST(request: NextRequest): Promise<Response> {
  if (await featureOff("site.cv_maker", "site.cv_maker_send")) return cvNotFound();
  const { t, locale } = await getCvMakerT(request.nextUrl.searchParams.get("lang"));
  const back = { path: CV_MAKER_PATH, locale };
  if (!isSameOrigin(request)) return cvFormResponse(request, 403, { ok: false, error: t("error.server"), code: "csrf" }, back);
  if (declaredTooLarge(request)) return cvFormResponse(request, 413, { ok: false, error: t("error.photoTooLarge"), fieldErrors: { photo: [t("error.photoTooLarge")] }, code: "too_large" }, back);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return cvFormResponse(request, 400, { ok: false, error: t("error.server"), code: "bad_request" }, back);
  }

  const details = readCvDetails(form, t);
  const send = readCvSendFields(form, t);
  if (!details.ok || !send.ok) {
    const fieldErrors = { ...(details.ok ? {} : details.fieldErrors), ...(send.ok ? {} : send.fieldErrors) };
    return cvFormResponse(request, 400, { ok: false, error: t("error.check"), fieldErrors, code: "invalid" }, back);
  }

  // Rate limit before the photo is converted, so the image work is limited too.
  const { ipHash } = await getRequestMeta();
  const limit = await rateLimit(`cv-maker:${ipHash ?? "unknown"}`, await getSetting("cv_maker.pdf_per_hour"), 3600);
  if (!limit.allowed) return cvFormResponse(request, 429, { ok: false, error: t("error.rateLimited"), code: "rate_limited" }, back);

  const photo = (await featureOn("cv_maker.photo")) ? await photoFromUpload(form.get("photo")) : ({ ok: true, jpeg: null } as const);
  if (!photo.ok) {
    const message = t(photo.reason === "too_large" ? "error.photoTooLarge" : "error.photoUnreadable");
    return cvFormResponse(request, 400, { ok: false, error: t("error.check"), fieldErrors: { photo: [message] }, code: "invalid" }, back);
  }

  try {
    const result = await sendCvToOffice(details.data, send.data, photo.jpeg, { ipHash }, t);
    return cvFormResponse(request, 200, { ok: true, data: { code: result.code } }, { ...back, sent: result.code });
  } catch (error) {
    if (error instanceof ActionError) {
      return cvFormResponse(request, error.code === "rate_limited" ? 429 : 400, { ok: false, error: error.message, fieldErrors: error.fieldErrors, code: error.code }, back);
    }
    logger.error("CV maker send failed", { error });
    return cvFormResponse(request, 500, { ok: false, error: t("error.server"), code: "server_error" }, back);
  }
}
