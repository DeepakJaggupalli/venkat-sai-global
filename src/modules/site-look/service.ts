import "server-only";

import { BRAND } from "@/config/site";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { createMediaAsset, syncMediaUsages } from "@/modules/content/service";
import { requireUploadedFile } from "@/modules/files";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSettings, setSetting } from "@/modules/settings";

import { HOME_BLOCK_KEYS, normalizeHomeLayout } from "./layout";
import { presetSelectable, themePreset } from "./presets";
import type { SaveHomeLayoutInput, SaveSiteLogoInput, SaveThemePresetInput } from "./schemas";

/**
 * Website look writes: the colour preset, the uploaded logo and the homepage layout (settings in the "Website
 * look" and "Homepage layout" groups). Changes need content.publish; a new logo upload also media.manage. Every
 * change is audited (site_look.*). Nothing here deletes earlier data: a removed logo stays in the media library.
 */

/** media_usages needs a uuid entity id; the website look is one singleton, so it uses this fixed id. */
export const SITE_LOOK_USAGE_ENTITY = { type: "site_look", id: "00000000-0000-0000-0000-000000000001", field: "logo" } as const;

function assertCan(ctx: StaffContext, permission: "content.publish" | "media.manage"): void {
  if (!staffCan(ctx, permission)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

export async function saveThemePreset(ctx: StaffContext, input: SaveThemePresetInput): Promise<{ changed: boolean }> {
  assertCan(ctx, "content.publish");
  // The page disables a set that fails a contrast check; the server refuses it too.
  if (!presetSelectable(themePreset(input.preset))) throw new ActionError("This colour set does not pass the contrast checks.", { fieldErrors: { preset: ["Choose a set that passes every check"] } });
  const { "site.theme_preset": before } = await getSettings(["site.theme_preset"]);
  if (before === input.preset) return { changed: false };
  await setSetting("site.theme_preset", input.preset, ctx.user.id);
  await audit({ action: "site_look.preset_saved", entityType: "site_look", entityId: null, actorUserId: ctx.user.id, metadata: { from: before, to: input.preset, label: themePreset(input.preset).label } });
  return { changed: true };
}

/**
 * A new logo (an uploaded image, purpose cms_media) goes into the media library as a public item without people,
 * with the text alternative, and is marked as used here so it cannot be deleted while it is the logo.
 * Without a new upload only the text alternative changes.
 */
export async function saveSiteLogo(ctx: StaffContext, input: SaveSiteLogoInput): Promise<{ uploaded: boolean }> {
  assertCan(ctx, "content.publish");
  const alt = input.alt ?? "";
  const current = await getSettings(["site.logo_media_id", "site.logo_alt"]);
  if (!input.fileId) {
    if (!current["site.logo_media_id"]) throw new ActionError("Upload a logo first.", { fieldErrors: { fileId: ["Upload a logo"] } });
    if (current["site.logo_alt"] !== alt) {
      await setSetting("site.logo_alt", alt, ctx.user.id);
      await audit({ action: "site_look.logo_alt_saved", entityType: "site_look", entityId: null, actorUserId: ctx.user.id });
    }
    return { uploaded: false };
  }

  assertCan(ctx, "media.manage");
  const file = await requireUploadedFile(input.fileId, { purposes: ["cms_media"] });
  if (!file.mimeType.startsWith("image/")) throw new ActionError("The logo must be an image (PNG, JPG, WebP or SVG).", { fieldErrors: { fileId: ["Upload an image"] } });
  const asset = await createMediaAsset(ctx, {
    fileId: file.id,
    title: "Website logo",
    altText: alt || BRAND.name,
    decorative: false,
    tags: ["website logo"],
    showsIdentifiablePeople: false,
    visibility: "public",
  });
  await syncMediaUsages(SITE_LOOK_USAGE_ENTITY.type, SITE_LOOK_USAGE_ENTITY.id, [{ assetId: asset.id, field: SITE_LOOK_USAGE_ENTITY.field }]);
  await setSetting("site.logo_media_id", asset.id, ctx.user.id);
  await setSetting("site.logo_alt", alt, ctx.user.id);
  await audit({ action: "site_look.logo_set", entityType: "site_look", entityId: null, actorUserId: ctx.user.id, metadata: { assetId: asset.id, previousAssetId: current["site.logo_media_id"] || null } });
  return { uploaded: true };
}

/** Back to the standard logo. The uploaded image stays in the media library (and may be deleted there now). */
export async function removeSiteLogo(ctx: StaffContext): Promise<{ changed: boolean }> {
  assertCan(ctx, "content.publish");
  const { "site.logo_media_id": before } = await getSettings(["site.logo_media_id"]);
  if (!before) return { changed: false };
  await setSetting("site.logo_media_id", "", ctx.user.id);
  await syncMediaUsages(SITE_LOOK_USAGE_ENTITY.type, SITE_LOOK_USAGE_ENTITY.id, []);
  await audit({ action: "site_look.logo_removed", entityType: "site_look", entityId: null, actorUserId: ctx.user.id, metadata: { assetId: before } });
  return { changed: true };
}

/**
 * Saves the order (every block once; missing ones are added in the standard order) and the hidden blocks. The
 * standard order is saved as an empty order, so the page keeps its own order (the content sections then follow
 * Content > Homepage again) and only the hidden blocks apply.
 */
export async function saveHomeLayout(ctx: StaffContext, input: SaveHomeLayoutInput): Promise<{ changed: boolean }> {
  assertCan(ctx, "content.publish");
  const order = [...input.layout.order, ...HOME_BLOCK_KEYS.filter((k) => !input.layout.order.includes(k))];
  const hidden = HOME_BLOCK_KEYS.filter((k) => input.layout.hidden.includes(k));
  const standardOrder = order.every((key, i) => key === HOME_BLOCK_KEYS[i]);
  const next = { order: standardOrder ? [] : order, hidden };
  const { "site.home_layout": saved } = await getSettings(["site.home_layout"]);
  const before = normalizeHomeLayout(saved);
  if (JSON.stringify(before) === JSON.stringify(next)) return { changed: false };
  await setSetting("site.home_layout", next, ctx.user.id);
  await audit({ action: "site_look.home_layout_saved", entityType: "site_look", entityId: null, actorUserId: ctx.user.id, metadata: { order, hidden } });
  return { changed: true };
}
