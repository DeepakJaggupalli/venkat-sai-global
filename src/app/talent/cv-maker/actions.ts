"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";

import { ActionError, fail, ok, type ActionResult } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { getCvMakerT } from "@/modules/cv-maker/i18n";
import { photoFromProfile } from "@/modules/cv-maker/photo";
import { readCvDetails, saveCvToProfile } from "@/modules/cv-maker/service";
import { getSetting } from "@/modules/settings";
import { assertFeature, featureOn } from "@/modules/settings/feature-gate";

import { requireConsentedCandidate } from "../_lib/guard";

/**
 * "Use as my profile CV" (talent.cv_maker_profile_save): the PDF is made again on the server from the submitted
 * fields (a file from the browser is never accepted) and replaces the worker's profile CV after they confirmed in the
 * dialog. The photo can only be the worker's own profile photo. Needs the age gate and, for a minor, guardian consent.
 */
export async function saveCvToProfileAction(formData: FormData): Promise<ActionResult> {
  const { t } = await getCvMakerT();
  try {
    await assertFeature("talent.cv_maker", "talent.cv_maker_profile_save");
    const session = await requireConsentedCandidate();
    const details = readCvDetails(formData, t);
    if (!details.ok) return fail(t("error.check"), details.fieldErrors, "invalid");
    const limit = await rateLimit(`cv-maker:user:${session.user.id}`, await getSetting("cv_maker.pdf_per_hour"), 3600);
    if (!limit.allowed) return fail(t("error.rateLimited"), undefined, "rate_limited");
    const withPhoto = formData.get("useProfilePhoto") === "true" && (await featureOn("cv_maker.photo"));
    await saveCvToProfile(session, details.data, withPhoto ? await photoFromProfile(session.candidate.photoFileId) : null);
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof ActionError) return fail(error.message, error.fieldErrors, error.code);
    logger.error("CV maker profile save failed", { error });
    return fail(t("error.server"));
  }
  revalidatePath("/talent/profile");
  revalidatePath("/talent/cv-maker");
  return ok(undefined, t("save.done"));
}
