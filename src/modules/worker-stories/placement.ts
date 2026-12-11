/**
 * Where an approved story may show: the trade pages and country pages of the landing-page registry
 * (src/modules/seo-landing/registry.ts). Pure, but kept out of rules.ts so client bundles do not carry the registry
 * content: the staff forms get the options as props.
 */
import { countryByCode, countryPath, keywordMatches, tradeBySlug, tradePath, TRADES } from "@/modules/seo-landing/registry";

import { STORIES_PATH } from "./rules";

export type TradePageOption = { slug: string; name: string };

/** Every trade page, for the staff placement form. */
export function tradePageOptions(): TradePageOption[] {
  return TRADES.map((t) => ({ slug: t.slug, name: t.name }));
}

export function isTradePageSlug(slug: string | null | undefined): slug is string {
  return Boolean(slug && tradeBySlug(slug));
}

/** The country page of a country code (Gulf countries in the registry), or null. */
export function countryPageFor(code: string | null | undefined): { name: string; slug: string } | null {
  const country = countryByCode(code);
  return country ? { name: country.name, slug: country.slug } : null;
}

/**
 * The trade page that best fits the trade a worker typed ("TIG welder" → welder, "pipe fitters" → pipe-fitter): the
 * trade whose name or poster keyword matches the longest part of the text. Null when nothing matches.
 */
export function guessTradeSlug(trade: string | null | undefined): string | null {
  const text = (trade ?? "").trim().toLowerCase();
  if (!text) return null;
  let best: { slug: string; length: number } | null = null;
  for (const t of TRADES) {
    for (const keyword of [t.name, t.plural, ...t.posterKeywords]) {
      const k = keyword.trim().toLowerCase();
      if (k && keywordMatches(text, [k]) && (!best || k.length > best.length)) best = { slug: t.slug, length: k.length };
    }
  }
  return best?.slug ?? null;
}

/**
 * The public pages a story shows on (or showed on before a change): /stories, /success-stories (its link band), the
 * trade page and the country page. Actions revalidate them after every change.
 */
export function storyPagePaths(row: { onTradePage: boolean; tradeSlug: string | null; onCountryPage: boolean; countryCode: string | null }): string[] {
  const paths = [STORIES_PATH, "/success-stories"];
  if (row.onTradePage && isTradePageSlug(row.tradeSlug)) paths.push(tradePath(row.tradeSlug));
  const country = row.onCountryPage ? countryByCode(row.countryCode) : undefined;
  if (country) paths.push(countryPath(country.slug));
  return paths;
}
