import "server-only";

import { isPublicLocale, type PublicLocale } from "@/i18n/config";
import { getPublicLocale } from "@/i18n/server";

import { marketingT, type MarketingT } from "./marketing-i18n";
import { overrideMarketingT } from "@/modules/public-text/runtime";

/**
 * Language for the homepage and /candidates: `?lang=` (a shared link or the hero switch, without changing the
 * saved preference; also the public-only Odia / Arabic) → the visitor's saved language (the "Language & region" dialog,
 * or the candidate's preference on sign-in) → English.
 */
export async function getMarketingT(langParam?: string | string[] | null): Promise<MarketingT> {
  const requested = Array.isArray(langParam) ? langParam[0] : langParam;
  const locale: PublicLocale = isPublicLocale(requested) ? requested : await getPublicLocale();
  return overrideMarketingT(marketingT(locale));
}
