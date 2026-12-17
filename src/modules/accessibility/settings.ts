import "server-only";

import { cookies } from "next/headers";

import { getSettings } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { A11Y_COOKIE, effectiveA11yPrefs, largestTextPercent, parseA11yPrefs, rememberSeconds, type A11yParts, type A11yPrefs } from "./prefs";

export type A11ySurface = "public" | "talent";

const SURFACE_SWITCH = { public: "site.a11y_bar", talent: "talent.a11y_bar" } as const;

export type A11yBarConfig = {
  parts: A11yParts;
  /** The saved choice from the visitor's cookie, with switched-off parts at their standard value. */
  prefs: A11yPrefs;
  /** Root font size of the "Larger" choice, in percent (a11y.largest_text_percent, on a 5% step). */
  largestPercent: number;
  /** Cookie lifetime in seconds (a11y.remember_days). */
  maxAgeSeconds: number;
};

/**
 * Everything the bar needs for one surface, or null while the bar is switched off there (a11y.bar, the surface
 * switch) or every part is off. Parents are applied by enabledFeatures (a11y.bar for every part; portal.talent too).
 */
export async function getA11yBarConfig(surface: A11ySurface): Promise<A11yBarConfig | null> {
  const on = await enabledFeatures();
  if (!on.has("a11y.bar") || !on.has(SURFACE_SWITCH[surface])) return null;
  const parts: A11yParts = { text: on.has("a11y.text_size"), contrast: on.has("a11y.high_contrast"), reading: on.has("a11y.simple_reading") };
  if (!parts.text && !parts.contrast && !parts.reading) return null;
  const [settings, jar] = await Promise.all([getSettings(["a11y.largest_text_percent", "a11y.remember_days"]), cookies()]);
  return {
    parts,
    prefs: effectiveA11yPrefs(parseA11yPrefs(jar.get(A11Y_COOKIE)?.value), parts),
    largestPercent: largestTextPercent(settings["a11y.largest_text_percent"]),
    maxAgeSeconds: rememberSeconds(settings["a11y.remember_days"]),
  };
}
