import "server-only";

import { DEFAULT_LOCALE, isLocale, LOCALES, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { overrideT } from "@/modules/public-text/runtime";
import { BEFORE_YOU_FLY_SOURCES } from "@/modules/seo-landing/content/before-you-fly";
import type { CountryContent, Source } from "@/modules/seo-landing/types";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * Translator and helpers of the practical guide section on the Gulf country pages (the country-guides namespace is
 * server-side only). `?lang=en|hi|te` picks the language of the section without changing the visitor's saved choice;
 * otherwise the saved People Portal language. With site.country_guides_languages off the guide is English only and
 * shows no language switch.
 */

export function countryGuideT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["country-guides"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["country-guides"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

export async function getCountryGuideT(langParam?: string | string[]): Promise<{ t: TFunction; locale: Locale; languages: readonly Locale[] }> {
  const languagesOn = await featureOn("site.country_guides_languages");
  const requested = Array.isArray(langParam) ? langParam[0] : langParam;
  const locale: Locale = !languagesOn ? DEFAULT_LOCALE : isLocale(requested) ? requested : await getLocale();
  return { t: await overrideT(countryGuideT(locale), "country-guides", locale), locale, languages: languagesOn ? LOCALES : [] };
}

export type GuideMission = { kind: "embassy" | "consulate"; city: string; url: string };

const MISSION_PREFIXES = [
  { prefix: "Embassy of India", kind: "embassy" },
  { prefix: "Consulate General of India", kind: "consulate" },
] as const;

/** The Indian embassy and consulates of a country, read from the reviewed country page's official links. */
export function guideMissions(country: Pick<CountryContent, "officialLinks">): GuideMission[] {
  return country.officialLinks.flatMap((link) => {
    const match = MISSION_PREFIXES.find((m) => link.label.startsWith(m.prefix));
    if (!match) return [];
    const city = link.label.slice(match.prefix.length).replace(/^[,\s]+/, "").trim();
    return [{ kind: match.kind, city, url: link.url }];
  });
}

/** MADAD and eMigrate: the same official sources as /before-you-fly (never a second copy of the addresses). */
export function guideSources(): { madad: Source; emigrate: Source } {
  return { madad: BEFORE_YOU_FLY_SOURCES.madad, emigrate: BEFORE_YOU_FLY_SOURCES.emigrate };
}
