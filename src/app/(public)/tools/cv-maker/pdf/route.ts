import type { NextRequest } from "next/server";

import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { getRequestMeta, isSameOrigin } from "@/lib/request";
import { cvFormResponse, cvNotFound, cvPdfResponse, declaredTooLarge } from "@/modules/cv-maker/http";
import { getCvMakerT } from "@/modules/cv-maker/i18n";
import { makeCvPdf } from "@/modules/cv-maker/pdf";
import { photoFromUpload } from "@/modules/cv-maker/photo";
import { cvFileName } from "@/modules/cv-maker/schemas";
import { readCvDetails } from "@/modules/cv-maker/service";
import { getSetting } from "@/modules/settings";
import { featureOff, featureOn } from "@/modules/settings/feature-gate";
import { CV_MAKER_PATH } from "@/modules/worker-tools/registry";

/**
 * POST /tools/cv-maker/pdf (site.cv_maker): the free CV maker form (multipart: the fields and an optional photo while
 * cv_maker.photo is on) → the CV as a PDF download. No account. Same-origin only; rate limited per network (setting
 * cv_maker.pdf_per_hour). Nothing is stored and no form contents are logged. Errors: ActionResult JSON for the
 * enhanced form, otherwise a redirect back to the page with an error flag.
 */
export const maxDuration = 30;

export async function POST(request: NextRequest): Promise<Response> {
  if (await featureOff("site.cv_maker")) return cvNotFound();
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
  if (!details.ok) return cvFormResponse(request, 400, { ok: false, error: t("error.check"), fieldErrors: details.fieldErrors, code: "invalid" }, back);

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
    return cvPdfResponse(await makeCvPdf(details.data, photo.jpeg), cvFileName(details.data.name));
  } catch (error) {
    logger.error("CV maker PDF failed", { error });
    return cvFormResponse(request, 500, { ok: false, error: t("error.server"), code: "server_error" }, back);
  }
}
