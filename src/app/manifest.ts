import type { MetadataRoute } from "next";

import { logger } from "@/lib/logger";
import { appManifest, previousManifest } from "@/modules/pwa/manifest";

/**
 * Web app manifest (PWA): installable shortcut to the public site with the brand colours and mark, and the share
 * target (src/modules/pwa/manifest.ts). site.app_shortcuts adds shortcuts, the maskable icon and the short name from
 * settings; off, or on any error, the previous manifest exactly. Built per request (switches and settings change, and
 * the build must not need a database).
 */
export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  try {
    return await appManifest();
  } catch (error) {
    logger.warn("App manifest extras could not be read; serving the previous manifest", { errorName: error instanceof Error ? error.name : typeof error });
    return previousManifest();
  }
}
