"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { removeSiteLogoSchema, saveHomeLayoutSchema, saveSiteLogoSchema, saveThemePresetSchema } from "./schemas";
import { removeSiteLogo, saveHomeLayout, saveSiteLogo, saveThemePreset } from "./service";
import { SITE_LOOK_ADMIN_PATH } from "./types";

/** Every public page shows the header, footer and colours, so the whole public site is refreshed. */
function refresh(): void {
  revalidatePath("/", "layout");
  revalidatePath(SITE_LOOK_ADMIN_PATH);
}

/** Form: `preset` (a key of THEME_PRESETS). content.publish. */
export const saveThemePresetAction = createFormAction(saveThemePresetSchema, async (input) => {
  const ctx = await requireStaff("content.publish");
  await assertFeature("site.look_controls", "site.theme_presets");
  const { changed } = await saveThemePreset(ctx, input);
  if (changed) refresh();
  return ok(undefined, changed ? "Colours saved. The public website uses them now." : "No changes to save.");
});

/** Form: `fileId` (new upload, purpose cms_media; needs media.manage too) and `alt`. content.publish. */
export const saveSiteLogoAction = createFormAction(saveSiteLogoSchema, async (input) => {
  const ctx = await requireStaff("content.publish");
  await assertFeature("site.look_controls", "site.custom_logo");
  const { uploaded } = await saveSiteLogo(ctx, input);
  refresh();
  return ok(undefined, uploaded ? "Logo saved. The website header and footer show it now." : "Text alternative saved.");
});

/** Back to the standard logo. content.publish. */
export const removeSiteLogoAction = createAction(removeSiteLogoSchema, async () => {
  const ctx = await requireStaff("content.publish");
  await assertFeature("site.look_controls", "site.custom_logo");
  const { changed } = await removeSiteLogo(ctx);
  if (changed) refresh();
  return ok(undefined, changed ? "The website shows the standard logo again." : "The standard logo is already shown.");
});

/** Form: `layout:json` ({ order, hidden }). content.publish. */
export const saveHomeLayoutAction = createFormAction(saveHomeLayoutSchema, async (input) => {
  const ctx = await requireStaff("content.publish");
  await assertFeature("site.look_controls", "site.home_layout");
  const { changed } = await saveHomeLayout(ctx, input);
  if (changed) refresh();
  return ok(undefined, changed ? "Homepage order saved." : "No changes to save.");
});
