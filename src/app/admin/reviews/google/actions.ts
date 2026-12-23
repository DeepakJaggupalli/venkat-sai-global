"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ActionError, createFormAction, ok } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";
import { setSetting } from "@/modules/settings";
import { cleanGoogleReviewUrl } from "@/modules/worker-reviews/google-link";

/** The Google review link from the Google Business Profile (blank removes it and hides every prompt). */
export const saveGoogleReviewUrlAction = createFormAction(z.object({ url: z.string().trim().max(500).optional() }), async ({ url }) => {
  const ctx = await requireStaff("settings.manage");
  await assertFeature("admin.google_reviews");
  const clean = cleanGoogleReviewUrl(url);
  if (url && !clean) throw new ActionError("That is not a Google review link.", { fieldErrors: { url: ["Paste the https link from your Google Business Profile (Ask for reviews), e.g. https://g.page/r/.../review"] } });
  await setSetting("reviews.google_review_url", clean, ctx.user.id);
  await audit({ action: "settings.updated", entityType: "platform_setting", entityId: "reviews.google_review_url", actorUserId: ctx.user.id, metadata: { group: "Google reviews", cleared: !clean } });
  revalidatePath("/admin/reviews/google");
  return ok(undefined, clean ? "Saved. The review buttons now show on the website." : "Removed. The review buttons are hidden.");
});
