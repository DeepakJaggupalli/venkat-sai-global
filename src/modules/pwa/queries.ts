import "server-only";

import { featureForPath } from "@/config/feature-paths";
import { SETTINGS } from "@/config/settings";
import type { Locale } from "@/i18n/config";
import type { TFunction } from "@/i18n/server";
import { PRACTICE_TESTS, practiceTestPath } from "@/modules/practice-tests/content";
import { practiceTestIn } from "@/modules/practice-tests/localise";
import { getSetting } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { OFFLINE_REFRESH_DAYS_MAX, OFFLINE_REFRESH_DAYS_MIN } from "./constants";
import { OFFLINE_PAGES, type OfflinePageId } from "./offline-pages";
import type { OfflineLink } from "./types";

export type OfflineEntry = { id: OfflinePageId; path: string; testSlug?: string };

/**
 * The pages to save on the phone in one language, in the order of OFFLINE_PAGES (practice test pages right after the
 * practice tests list): each kept only while its offline switch, its page switch and the switch of its public path
 * are on. Empty while site.offline_tools is off. Pages that take `?lang=` get it, so the copy is in that language.
 */
export async function offlinePagesFor(locale: Locale): Promise<OfflineEntry[]> {
  const on = await enabledFeatures();
  if (!on.has("site.offline_tools")) return [];
  const withLang = (path: string, lang: boolean) => (lang ? `${path}?lang=${locale}` : path);
  const out: OfflineEntry[] = [];
  for (const page of OFFLINE_PAGES) {
    const pathKey = featureForPath(page.path);
    if (!on.has(page.offlineFeature) || !on.has(page.pageFeature) || (pathKey && !on.has(pathKey))) continue;
    out.push({ id: page.id, path: withLang(page.path, page.lang) });
    if (page.id === "practice_tests") {
      for (const test of PRACTICE_TESTS) out.push({ id: "practice_test", path: practiceTestPath(test.slug, locale), testSlug: test.slug });
    }
  }
  return out;
}

/**
 * Titles of the saved pages for the worker (Worker tools card titles; the practice tests by their own title in the
 * language when that translation is published). `toolsT` is the worker-tools translator, `t` worker-offline.
 */
export function offlineLinks(entries: readonly OfflineEntry[], locale: Locale, toolsT: TFunction, t: TFunction): OfflineLink[] {
  return entries.map((entry) => ({ id: entry.id, path: entry.path, title: offlineTitle(entry, locale, toolsT, t) }));
}

function offlineTitle(entry: OfflineEntry, locale: Locale, toolsT: TFunction, t: TFunction): string {
  if (entry.id === "tools") return toolsT("hub.title");
  if (entry.id === "offline") return t("offline.title");
  if (entry.id === "practice_test") {
    const test = PRACTICE_TESTS.find((item) => item.slug === entry.testSlug);
    return t("page.practiceTest", { name: test ? practiceTestIn(test, locale).test.title : "" });
  }
  return toolsT(`tool.${entry.id}.title`);
}

/** offline_tools.refresh_days, kept inside its bounds. */
export async function offlineRefreshDays(): Promise<number> {
  const value = Number(await getSetting("offline_tools.refresh_days"));
  if (!Number.isFinite(value)) return SETTINGS["offline_tools.refresh_days"].default;
  return Math.min(OFFLINE_REFRESH_DAYS_MAX, Math.max(OFFLINE_REFRESH_DAYS_MIN, Math.round(value)));
}
