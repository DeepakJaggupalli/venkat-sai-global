import "server-only";

import { cache } from "react";

import { resolveHomepageSections } from "@/components/public/home/sections";
import { BRAND } from "@/config/site";
import { logger } from "@/lib/logger";
import { getSingletonData, resolvePublicAssets } from "@/modules/content/queries";
import { getSettings } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { normalizeHomeLayout } from "./layout";
import { isThemePresetKey, STANDARD_THEME_PRESET, themePresetClass, type ThemePresetKey } from "./presets";
import type { SiteLogoData, SiteLook } from "./types";

/** The homepage calls `arrangeHomeBlocks` with the layout from `getSiteLook` (one import for the page). */
export { arrangeHomeBlocks } from "./layout";

const LOOK_KEYS = ["site.theme_preset", "site.logo_media_id", "site.logo_alt", "site.home_layout"] as const;

/** Fallback size of a logo whose file has no recorded size (an SVG): only the shape matters, CSS sets the height. */
const LOGO_FALLBACK = { width: 240, height: 48 };

/** The uploaded logo while it is public, active and safe in the media library; null otherwise (standard logo). */
async function loadPublicLogo(assetId: string, alt: string): Promise<SiteLogoData | null> {
  const asset = (await resolvePublicAssets([assetId]))[assetId];
  if (!asset || asset.kind !== "image" || !asset.url) return null;
  return {
    url: asset.variants.md ?? asset.url,
    alt: alt.trim() || BRAND.name,
    width: asset.width ?? LOGO_FALLBACK.width,
    height: asset.height ?? LOGO_FALLBACK.height,
  };
}

const EMPTY: SiteLook = { presetClass: null, logo: null, homeLayout: null };

/**
 * The website look for this request (cached): the preset class, the uploaded logo and the homepage layout, each
 * only while its own switch and site.look_controls are on (enabledFeatures applies the parent). Any failure
 * falls back to the standard look rather than breaking the public site.
 */
export const getSiteLook = cache(async (): Promise<SiteLook> => {
  try {
    const on = await enabledFeatures();
    if (!on.has("site.look_controls")) return EMPTY;
    const s = await getSettings([...LOOK_KEYS]);
    const layout = on.has("site.home_layout") ? normalizeHomeLayout(s["site.home_layout"]) : null;
    const logoId = on.has("site.custom_logo") ? s["site.logo_media_id"].trim() : "";
    return {
      presetClass: on.has("site.theme_presets") ? themePresetClass(s["site.theme_preset"]) : null,
      logo: logoId ? await loadPublicLogo(logoId, s["site.logo_alt"]) : null,
      homeLayout: layout && (layout.order.length || layout.hidden.length) ? layout : null,
    };
  } catch (error) {
    logger.warn("Website look could not be loaded; the standard look is shown", { error });
    return EMPTY;
  }
});

export type SiteLookAdmin = {
  preset: ThemePresetKey;
  logo: { assetId: string; alt: string; live: SiteLogoData | null } | null;
  homeLayout: { order: string[]; hidden: string[] };
  /** CMS homepage sections that are shown (Content > Homepage, published). */
  cmsShown: string[];
};

/** Saved values for the Website look page (whatever the switches), with the logo as the public site would see it. */
export async function getSiteLookAdmin(): Promise<SiteLookAdmin> {
  const [s, home] = await Promise.all([getSettings([...LOOK_KEYS]), getSingletonData("homepage").catch(() => null)]);
  const logoId = s["site.logo_media_id"].trim();
  const alt = s["site.logo_alt"];
  return {
    preset: isThemePresetKey(s["site.theme_preset"]) ? s["site.theme_preset"] : STANDARD_THEME_PRESET,
    logo: logoId ? { assetId: logoId, alt, live: await loadPublicLogo(logoId, alt) } : null,
    homeLayout: normalizeHomeLayout(s["site.home_layout"]),
    cmsShown: resolveHomepageSections(home?.sections).map((section) => section.key),
  };
}
