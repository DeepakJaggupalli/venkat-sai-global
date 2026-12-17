/**
 * Accessibility bar preferences (client-safe, pure). The visitor's choice lives in one preference cookie on their
 * device, `vsg_a11y`, serialised short (`t1c0r1`: text size index, high contrast, simple reading) and parsed strictly:
 * anything else is the standard look. Nothing is stored on our side.
 */

export const A11Y_COOKIE = "vsg_a11y";

export const A11Y_TEXT_SIZES = ["standard", "large", "larger"] as const;
export type A11yTextSize = (typeof A11Y_TEXT_SIZES)[number];

export type A11yPrefs = { text: A11yTextSize; contrast: boolean; reading: boolean };

/** Which parts of the bar are switched on (a part that is off is ignored even when the cookie has it). */
export type A11yParts = { text: boolean; contrast: boolean; reading: boolean };

export const DEFAULT_A11Y_PREFS: A11yPrefs = { text: "standard", contrast: false, reading: false };

/** Bounds of the two settings (mirrors the admin settings catalogue). */
export const A11Y_LARGEST_TEXT = { min: 110, max: 150, fallback: 125 } as const;
export const A11Y_REMEMBER_DAYS = { min: 30, max: 730, fallback: 365 } as const;

const PATTERN = /^t([012])c([01])r([01])$/;
const DAY_SECONDS = 60 * 60 * 24;

export function parseA11yPrefs(raw: string | null | undefined): A11yPrefs {
  const match = typeof raw === "string" ? PATTERN.exec(raw) : null;
  if (!match) return DEFAULT_A11Y_PREFS;
  return { text: A11Y_TEXT_SIZES[Number(match[1])]!, contrast: match[2] === "1", reading: match[3] === "1" };
}

export function serializeA11yPrefs(prefs: A11yPrefs): string {
  return `t${A11Y_TEXT_SIZES.indexOf(prefs.text)}c${prefs.contrast ? 1 : 0}r${prefs.reading ? 1 : 0}`;
}

export function isDefaultA11yPrefs(prefs: A11yPrefs): boolean {
  return prefs.text === "standard" && !prefs.contrast && !prefs.reading;
}

/** The saved choice with every switched-off part back at its standard value. */
export function effectiveA11yPrefs(prefs: A11yPrefs, parts: A11yParts): A11yPrefs {
  return { text: parts.text ? prefs.text : "standard", contrast: parts.contrast && prefs.contrast, reading: parts.reading && prefs.reading };
}

function clampInt(value: unknown, bounds: { min: number; max: number; fallback: number }): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return bounds.fallback;
  return Math.min(bounds.max, Math.max(bounds.min, Math.round(n)));
}

const roundTo5 = (n: number) => Math.round(n / 5) * 5;

/** The "Larger" size in percent: the setting rounded to a 5% step within 110..150 (a11y.css has one rule per step). */
export function largestTextPercent(setting: unknown): number {
  return roundTo5(clampInt(setting, A11Y_LARGEST_TEXT));
}

/** Root font size in percent for a text size, or null for the standard size. "Large" is half way, on a 5% step. */
export function textPercent(size: A11yTextSize, largest: number): number | null {
  if (size === "standard") return null;
  if (size === "larger") return largest;
  return Math.max(105, roundTo5((100 + largest) / 2));
}

/** Cookie lifetime in seconds from the a11y.remember_days setting (30..730 days). */
export function rememberSeconds(setting: unknown): number {
  return clampInt(setting, A11Y_REMEMBER_DAYS) * DAY_SECONDS;
}
