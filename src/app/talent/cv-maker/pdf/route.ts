import type { NextRequest } from "next/server";

import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/request";
import { cvFormResponse, cvNotFound, cvPdfResponse } from "@/modules/cv-maker/http";
import { getCvMakerT } from "@/modules/cv-maker/i18n";
import { makeCvPdf } from "@/modules/cv-maker/pdf";
import { photoFromProfile } from "@/modules/cv-maker/photo";
import { cvFileName } from "@/modules/cv-maker/schemas";
import { readCvDetails } from "@/modules/cv-maker/service";
import { getSetting } from "@/modules/settings";
import { featureOff, featureOn } from "@/modules/settings/feature-gate";

import { requireOnboardedCandidate } from "../../_lib/guard";

const BACK = "/talent/cv-maker";

/**
 * POST /talent/cv-maker/pdf (talent.cv_maker): the People Portal CV maker form → the CV as a PDF download. The worker
 * must be signed in and past the age gate; the photo can only be their own profile photo (cv_maker.photo). Rate
 * limited per worker (setting cv_maker.pdf_per_hour). Nothing is stored.
 */
export const maxDuration = 30;

export async function POST(request: NextRequest): Promise<Response> {
  if (await featureOff("talent.cv_maker")) return cvNotFound();
  const session = await requireOnboardedCandidate();
  const { t, locale } = await getCvMakerT();
  const back = { path: BACK, locale };
  if (!isSameOrigin(request)) return cvFormResponse(request, 403, { ok: false, error: t("error.server"), code: "csrf" }, back);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return cvFormResponse(request, 400, { ok: false, error: t("error.server"), code: "bad_request" }, back);
  }
  const details = readCvDetails(form, t);
  if (!details.ok) return cvFormResponse(request, 400, { ok: false, error: t("error.check"), fieldErrors: details.fieldErrors, code: "invalid" }, back);

  const limit = await rateLimit(`cv-maker:user:${session.user.id}`, await getSetting("cv_maker.pdf_per_hour"), 3600);
  if (!limit.allowed) return cvFormResponse(request, 429, { ok: false, error: t("error.rateLimited"), code: "rate_limited" }, back);

  try {
    const withPhoto = form.get("useProfilePhoto") === "true" && (await featureOn("cv_maker.photo"));
    const photo = withPhoto ? await photoFromProfile(session.candidate.photoFileId) : null;
    return cvPdfResponse(await makeCvPdf(details.data, photo), cvFileName(details.data.name));
  } catch (error) {
    logger.error("CV maker PDF failed (People Portal)", { error });
    return cvFormResponse(request, 500, { ok: false, error: t("error.server"), code: "server_error" }, back);
  }
}
