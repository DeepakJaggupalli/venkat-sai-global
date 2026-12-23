import "server-only";

import { SETTINGS } from "@/config/settings";
import { DEFAULT_LOCALE, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { overrideT } from "@/modules/public-text/runtime";
import { getSettings } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { SCANNER_LABEL_KEYS, type ScannerConfig, type ScannerLabels } from "./types";

/** Where the uploader is: the People Portal, or the private upload links and Send your CV pages. */
export type ScannerArea = "talent" | "site";

const AREA_SWITCH = { talent: "talent.doc_scanner", site: "site.doc_scanner" } as const;

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** The worker-scanner code text in one language (missing keys fall back to English). */
function scannerT(locale: Locale): (key: string) => string {
  const messages = MESSAGES[locale]?.["worker-scanner"] ?? {};
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-scanner"] ?? {};
  return (key) => translate(messages, fallback, key, undefined, locale);
}

/** The worker-scanner words in one language; `t` defaults to the code text (scannerFor passes the Website text one). */
export function scannerLabels(locale: Locale = DEFAULT_LOCALE, t: (key: string) => string = scannerT(locale)): ScannerLabels {
  return Object.fromEntries(SCANNER_LABEL_KEYS.map((key) => [key, t(key)])) as ScannerLabels;
}

/**
 * The scanner for one area, or null while files.doc_scanner or the area's switch (talent.doc_scanner,
 * site.doc_scanner; parents applied) is off, so every uploader renders exactly as before. Words in `locale`
 * (English when none). Settings are clamped to the admin bounds.
 */
export async function scannerFor(area: ScannerArea, locale?: Locale): Promise<ScannerConfig | null> {
  const on = await enabledFeatures();
  if (!on.has("files.doc_scanner") || !on.has(AREA_SWITCH[area])) return null;
  const lang = locale ?? DEFAULT_LOCALE;
  const [settings, t] = await Promise.all([getSettings(["scanner.max_pages", "scanner.page_long_side"]), overrideT(scannerT(lang), "worker-scanner", lang)]);
  return {
    labels: scannerLabels(lang, t),
    maxPages: clamp(Number(settings["scanner.max_pages"]), 1, 20, SETTINGS["scanner.max_pages"].default),
    pageLongSide: clamp(Number(settings["scanner.page_long_side"]), 1000, 2400, SETTINGS["scanner.page_long_side"].default),
  };
}
