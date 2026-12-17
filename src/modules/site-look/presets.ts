/**
 * Colour presets for the public website (client-safe, pure). Each preset sets the ONE accent of the palette:
 *   fill   icons, dots, rings and small highlights (never text, never white text on it)
 *   text   accent text and links on white, on the soft tint and on the grey bands
 *   soft   the light tint behind selected chips, badges and banners
 *   faint  the lightest tint (announcement bar, search highlights, small chips: --brand-gold-soft)
 *   onInk  accent labels on the near-black blocks
 * `standard` is today's look (the values in src/app/globals.css) and adds no class. Every other preset has a
 * `.theme-<key>` class in src/app/(public)/theme-presets.css with the SAME values: change both together.
 * The contrast figures shown on the Website look page are computed here, never typed in.
 */

export type ThemePreset = {
  key: string;
  label: string;
  fill: string;
  text: string;
  soft: string;
  faint: string;
  onInk: string;
};

export const THEME_PRESETS = [
  { key: "standard", label: "Standard blue", fill: "#0ea5e9", text: "#0369a1", soft: "#e0f2fe", faint: "#f0f9ff", onInk: "#7dd3fc" },
  { key: "teal", label: "Teal", fill: "#0d9488", text: "#115e59", soft: "#ccfbf1", faint: "#f0fdfa", onInk: "#5eead4" },
  { key: "green", label: "Green", fill: "#059669", text: "#065f46", soft: "#d1fae5", faint: "#ecfdf5", onInk: "#6ee7b7" },
  { key: "indigo", label: "Indigo", fill: "#4f46e5", text: "#3730a3", soft: "#e0e7ff", faint: "#eef2ff", onInk: "#a5b4fc" },
  { key: "saffron", label: "Saffron", fill: "#ea580c", text: "#9a3412", soft: "#ffedd5", faint: "#fff7ed", onInk: "#fdba74" },
  { key: "maroon", label: "Maroon", fill: "#e11d48", text: "#9f1239", soft: "#ffe4e6", faint: "#fff1f2", onInk: "#fda4af" },
] as const satisfies readonly ThemePreset[];

export type ThemePresetKey = (typeof THEME_PRESETS)[number]["key"];

export const THEME_PRESET_KEYS = THEME_PRESETS.map((p) => p.key) as [ThemePresetKey, ...ThemePresetKey[]];

export const STANDARD_THEME_PRESET: ThemePresetKey = "standard";

/** Backgrounds the accent text is read on (white, the grey band of the new look, the classic grey band). */
const WHITE = "#ffffff";
const STEEL = "#f2f4f6";
const INK = "#0a0a0b";

/** WCAG 2.2 minimums: 4.5:1 for normal text, 3:1 for icons, rings and other non-text marks. */
export const TEXT_MIN = 4.5;
export const NON_TEXT_MIN = 3;

export function isThemePresetKey(value: unknown): value is ThemePresetKey {
  return typeof value === "string" && (THEME_PRESET_KEYS as readonly string[]).includes(value);
}

export function themePreset(key: string): ThemePreset {
  return THEME_PRESETS.find((p) => p.key === key) ?? THEME_PRESETS[0];
}

/** Class for the public layout root; null for the standard colours (and for an unknown saved value). */
export function themePresetClass(key: string): string | null {
  return isThemePresetKey(key) && key !== STANDARD_THEME_PRESET ? `theme-${key}` : null;
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`Not a #rrggbb colour: ${hex}`);
  const [r, g, b] = [m[1]!, m[2]!, m[3]!].map((part) => channel(parseInt(part, 16)));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** WCAG contrast ratio of two #rrggbb colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

export type PresetCheck = { label: string; ratio: number; min: number; passes: boolean };

/** Every pairing the website uses for one preset, with its computed ratio and the WCAG minimum. */
export function presetChecks(preset: ThemePreset): PresetCheck[] {
  const check = (label: string, fg: string, bg: string, min: number): PresetCheck => {
    const ratio = contrastRatio(fg, bg);
    return { label, ratio, min, passes: ratio >= min };
  };
  return [
    check("Text on white", preset.text, WHITE, TEXT_MIN),
    check("Text on the tint", preset.text, preset.soft, TEXT_MIN),
    check("Text on the light tint", preset.text, preset.faint, TEXT_MIN),
    check("Text on the grey bands", preset.text, STEEL, TEXT_MIN),
    check("Labels on black blocks", preset.onInk, INK, TEXT_MIN),
    check("Icons and rings on white", preset.fill, WHITE, NON_TEXT_MIN),
  ];
}

/** "5.9:1", rounded down so a figure never looks better than it is. */
export function formatRatio(ratio: number): string {
  return `${(Math.floor(ratio * 10) / 10).toFixed(1)}:1`;
}

/**
 * Presets staff may choose: every check passes. The standard colours are today's look (switched off = these) and
 * always allowed; the page shows their real figures, including the light-blue fill below 3:1 on white.
 */
export function presetSelectable(preset: ThemePreset): boolean {
  return preset.key === STANDARD_THEME_PRESET || presetChecks(preset).every((c) => c.passes);
}
