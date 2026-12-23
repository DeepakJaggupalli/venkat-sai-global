import "server-only";

import { SETTINGS } from "@/config/settings";
import { DEFAULT_LOCALE, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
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

/** The worker-scanner words in one language (missing keys fall back to English). */
export function scannerLabels(locale: Locale = DEFAULT_LOCALE): ScannerLabels {
  const messages = MESSAGES[locale]?.["worker-scanner"] ?? {};
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-scanner"] ?? {};
  return Object.fromEntries(SCANNER_LABEL_KEYS.map((key) => [key, translate(messages, fallback, key, undefined, locale)])) as ScannerLabels;
}

/**
 * The scanner for one area, or null while files.doc_scanner or the area's switch (talent.doc_scanner,
 * site.doc_scanner; parents applied) is off, so every uploader renders exactly as before. Words in `locale`
 * (English when none). Settings are clamped to the admin bounds.
 */
export async function scannerFor(area: ScannerArea, locale?: Locale): Promise<ScannerConfig | null> {
  const on = await enabledFeatures();
  if (!on.has("files.doc_scanner") || !on.has(AREA_SWITCH[area])) return null;
  const settings = await getSettings(["scanner.max_pages", "scanner.page_long_side"]);
  return {
    labels: scannerLabels(locale ?? DEFAULT_LOCALE),
    maxPages: clamp(Number(settings["scanner.max_pages"]), 1, 20, SETTINGS["scanner.max_pages"].default),
    pageLongSide: clamp(Number(settings["scanner.page_long_side"]), 1000, 2400, SETTINGS["scanner.page_long_side"].default),
  };
}
