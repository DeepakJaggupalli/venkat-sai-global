"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ActionError, createAction, createFormAction, ok } from "@/lib/actions";
import { indexNowEnabled, submitToIndexNow } from "@/lib/indexnow";
import { audit } from "@/modules/audit";
import { requireStaff } from "@/modules/identity/authz";
import { landingPaths } from "@/modules/seo-landing/openings";
import { cleanVerificationCode, isVerificationInputValid } from "@/modules/seo-landing/verification-code";
import { setSetting } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";

const code = z.string().trim().max(400).optional();

/** Google Search Console and Bing ownership codes (the code or the whole tag can be pasted; blank removes it). */
export const saveVerificationAction = createFormAction(z.object({ google: code, bing: code }), async ({ google, bing }) => {
  const ctx = await requireStaff("settings.manage");
  const fieldErrors: Record<string, string[]> = {};
  if (!isVerificationInputValid(google)) fieldErrors.google = ["Paste the code, or the whole tag, that Google Search Console shows under HTML tag."];
  if (!isVerificationInputValid(bing)) fieldErrors.bing = ["Paste the code, or the whole tag, that Bing Webmaster Tools shows under HTML Meta Tag."];
  if (Object.keys(fieldErrors).length) throw new ActionError("Please check the codes.", { fieldErrors });
  await setSetting("seo.google_verification", cleanVerificationCode(google), ctx.user.id);
  await setSetting("seo.bing_verification", cleanVerificationCode(bing), ctx.user.id);
  await audit({ action: "settings.updated", entityType: "platform_setting", entityId: "seo.verification", actorUserId: ctx.user.id, metadata: { group: "Search engines" } });
  revalidatePath("/admin/seo");
  revalidatePath("/");
  return ok(undefined, "Saved. Now press Verify in Google Search Console or Bing Webmaster Tools.");
});

/** Sends every landing page to Bing and the other IndexNow search engines now (normally done daily and on publish). */
export const sendLandingPagesAction = createAction(z.object({}), async () => {
  const ctx = await requireStaff("settings.manage");
  if (!indexNowEnabled()) throw new ActionError("Only the live website can send pages to search engines.", { code: "not_live" });
  if (!(await featureOn("seo.indexnow"))) throw new ActionError("Instant indexing is switched off in Settings, Modules.", { code: "feature_off" });
  const { submitted } = await submitToIndexNow(await landingPaths());
  if (!submitted) throw new ActionError("The search engines did not take the pages just now. Please try again in a few minutes.");
  await audit({ action: "seo.pages_submitted", entityType: "platform_setting", entityId: "seo.indexnow", actorUserId: ctx.user.id, metadata: { submitted } });
  return ok(undefined, `${submitted} pages sent to Bing and the other IndexNow search engines.`);
});
