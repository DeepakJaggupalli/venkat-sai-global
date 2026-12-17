"use server";

import { revalidatePath } from "next/cache";

import { createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { saveShareSitesSchema } from "./schemas";
import { saveShareSites } from "./service";
import { SHARE_KIT_SITES_PATH } from "./sites";

/** Save the share kit sites: on/off, name, posting page, text, picture size and order (settings.manage). */
export const saveShareSitesAction = createFormAction(saveShareSitesSchema, async (input) => {
  const ctx = await requireStaff("settings.manage");
  await assertFeature("social.share_kit");
  const { changed } = await saveShareSites(ctx, input);
  revalidatePath(SHARE_KIT_SITES_PATH);
  revalidatePath("/admin/requirements/posters", "layout");
  return ok(undefined, changed ? "Share kit sites saved." : "No changes to save.");
});
