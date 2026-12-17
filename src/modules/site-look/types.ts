/**
 * Website look types (client-safe).
 */

/** The uploaded logo as the public header and footer draw it (only while it is public in the media library). */
export type SiteLogoData = { url: string; alt: string; width: number; height: number };

/** What the public layout and homepage apply. Each part is null while its switch (or site.look_controls) is off. */
export type SiteLook = {
  /** `.theme-<key>` for the layout root; null = the standard colours. */
  presetClass: string | null;
  logo: SiteLogoData | null;
  /** Saved homepage order and hidden blocks; null = the standard order. */
  homeLayout: { order: string[]; hidden: string[] } | null;
};

/** The Website look page in the Command Centre. */
export const SITE_LOOK_ADMIN_PATH = "/admin/content/look";
