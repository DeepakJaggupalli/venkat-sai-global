/**
 * Website look form schemas (client-safe).
 */
import { z } from "zod";

import { HOME_BLOCK_KEYS } from "./layout";
import { THEME_PRESET_KEYS } from "./presets";

export const LOGO_ALT_MAX = 120;

export const saveThemePresetSchema = z.object({
  preset: z.enum(THEME_PRESET_KEYS, "Choose one of the colour sets"),
});
export type SaveThemePresetInput = z.output<typeof saveThemePresetSchema>;

/** A new upload (purpose cms_media) and/or the text alternative; blank text = the business name. */
export const saveSiteLogoSchema = z.object({
  fileId: z.uuid("Upload the logo again").optional(),
  alt: z.string().trim().max(LOGO_ALT_MAX, `At most ${LOGO_ALT_MAX} characters`).optional(),
});
export type SaveSiteLogoInput = z.output<typeof saveSiteLogoSchema>;

export const removeSiteLogoSchema = z.object({});

/** The whole list from the admin form (`layout:json`): every block once, in order, and the ones not shown. */
export const saveHomeLayoutSchema = z.object({
  layout: z
    .object({
      order: z.array(z.enum(HOME_BLOCK_KEYS)).max(HOME_BLOCK_KEYS.length),
      hidden: z.array(z.enum(HOME_BLOCK_KEYS)).max(HOME_BLOCK_KEYS.length),
    })
    .refine((v) => new Set(v.order).size === v.order.length, "A section is listed twice. Reload the page and try again."),
});
export type SaveHomeLayoutInput = z.output<typeof saveHomeLayoutSchema>;
