import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";

import { featureForPath } from "@/config/feature-paths";
import { FEATURES, type FeatureKey } from "@/config/features";
import { SETTINGS } from "@/config/settings";
import { ActionError } from "@/lib/actions";

import { getSetting, isFeatureEnabled } from "./index";

/**
 * Feature switches (Settings, Modules) applied at every entry point:
 *   pages            await requireFeature("site.bookings")              -> "page not found" while off
 *   server actions   await assertFeature("site.bookings")               -> friendly error while off
 *   route handlers   if (await featureOff("payments.upi")) return 404
 *   links            (await enabledFeatures()).has(key) / linkAllowed(href)
 */

/** Every switch's on/off state for this request (one database read, cached per request). */
export const enabledFeatures = cache(async (): Promise<Set<FeatureKey>> => {
  const keys = Object.keys(FEATURES) as FeatureKey[];
  const states = await Promise.all(keys.map((k) => isFeatureEnabled(k)));
  return new Set(keys.filter((_, i) => states[i]));
});

export async function featureOn(key: FeatureKey): Promise<boolean> {
  return (await enabledFeatures()).has(key);
}

export async function featureOff(...keys: FeatureKey[]): Promise<boolean> {
  const on = await enabledFeatures();
  return keys.some((k) => !on.has(k));
}

/** For public pages: shows "page not found" while any of the features is switched off. */
export async function requireFeature(...keys: FeatureKey[]): Promise<void> {
  if (await featureOff(...keys)) notFound();
}

/** For server actions: a clear error while the feature is switched off (the text is set on Settings, Modules). */
export async function assertFeature(...keys: FeatureKey[]): Promise<void> {
  if (!(await featureOff(...keys))) return;
  const message = (await getSetting("features.off_message")).trim() || SETTINGS["features.off_message"].default;
  throw new ActionError(message, { code: "feature_off" });
}

/** Keeps only links whose feature is on (links to always-available pages are kept). */
export async function linkAllowed(href: string | null | undefined): Promise<boolean> {
  const key = featureForPath(href);
  return key ? (await enabledFeatures()).has(key) : true;
}

export async function filterLinks<T extends { href: string }>(links: readonly T[]): Promise<T[]> {
  const on = await enabledFeatures();
  return links.filter((l) => {
    const key = featureForPath(l.href);
    return !key || on.has(key);
  });
}
