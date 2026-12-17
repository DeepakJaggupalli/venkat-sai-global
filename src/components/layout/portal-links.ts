import "server-only";

import type { FeatureKey } from "@/config/features";
import { NAVIGATION } from "@/config/navigation";
import { enabledFeatures } from "@/modules/settings/feature-gate";

/**
 * Portal pages that belong to a switch (Settings, Modules), taken from the menus: a nav item with `feature` owns its
 * path and everything under it (/employer/pipeline/…, /agency/offers?tab=…). Dashboards use this to hide tiles,
 * buttons and "how to use" steps that would open a switched-off page. Longest path first, so the closest item wins.
 */
const PORTAL_PATH_FEATURES: readonly { path: string; feature: FeatureKey }[] = Object.values(NAVIGATION)
  .flatMap((sections) => sections.flatMap((section) => section.items))
  .flatMap((item) => (item.feature ? [{ path: pathOf(item.href), feature: item.feature }] : []))
  .sort((a, b) => b.path.length - a.path.length);

function pathOf(href: string): string {
  const path = href.split(/[?#]/)[0] ?? "";
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

/** The switch that owns a portal link, or null (always available). */
export function featureForPortalPath(href: string | null | undefined): FeatureKey | null {
  if (!href) return null;
  const path = pathOf(href);
  return PORTAL_PATH_FEATURES.find((rule) => path === rule.path || path.startsWith(`${rule.path}/`))?.feature ?? null;
}

export type PortalLinkCheck = (href: string | null | undefined) => boolean;

/** For this request: true when a portal link opens a page that is switched on (links without a switch are kept). */
export async function portalLinkCheck(): Promise<PortalLinkCheck> {
  const on = await enabledFeatures();
  return (href) => {
    const key = featureForPortalPath(href);
    return !key || on.has(key);
  };
}
