import { flagSrc } from "@/components/public/flag";
import type { PosterCard } from "@/components/public/requirements/data";
import { formatRelative } from "@/lib/format";
import { keywordMatches } from "@/modules/seo-landing/registry";
import type { TradeContent } from "@/modules/seo-landing/types";

import { trackedPath } from "./links";
import type { WidgetOptions, WidgetTheme } from "./schemas";

/**
 * What the widget shows (pure): the openings picked from the published requirement posters, each with its UTM-tagged
 * link to the requirement page, or a neutral notice. render.ts turns it into the HTML page.
 */

/** Trade names shown per opening; the rest are counted ("and 2 more"), as on the requirement cards. */
const TRADES_SHOWN = 3;

export type WidgetOpening = {
  id: string;
  title: string;
  /** The requirement page, with UTM tags. */
  href: string;
  countryName: string | null;
  /** /flags/<iso2>.svg, or null when the country has no flag file. */
  flag: string | null;
  /** "Welder, Pipe fitter, Rigger and 2 more", or null when the poster lists no trades. */
  trades: string | null;
  /** ISO timestamp of publication and its relative form ("3 days ago"). */
  postedAt: string;
  posted: string;
};

/** "empty": nothing published matches. "unavailable": the widget or the requirements page is switched off, or loading failed. */
export type WidgetNoticeReason = "empty" | "unavailable";

export type WidgetView =
  | {
      kind: "list";
      theme: WidgetTheme;
      /** "Welder · Saudi Arabia" when the widget is filtered, else null. */
      scope: string | null;
      openings: WidgetOpening[];
      seeAllHref: string;
    }
  | { kind: "notice"; theme: WidgetTheme; reason: WidgetNoticeReason; homeHref: string };

export type WidgetTradeFilter = Pick<TradeContent, "name" | "posterKeywords">;

/**
 * Newest first as loaded, at most `limit`. With a trade: only posters whose title or trade lines match its keywords
 * (the same rule as the trade landing pages).
 */
export function pickOpenings<T extends Pick<PosterCard, "title" | "trades">>(posters: readonly T[], { trade, limit }: { trade?: WidgetTradeFilter; limit: number }): T[] {
  const keywords = trade?.posterKeywords ?? [];
  const matching = keywords.length ? posters.filter((p) => keywordMatches([p.title, ...p.trades.map((t) => t.trade)].join(" "), keywords)) : posters;
  return matching.slice(0, Math.max(0, Math.trunc(limit)));
}

/** "Welder, Pipe fitter, Rigger and 2 more"; null without trade lines. */
export function tradesLine(trades: readonly { trade: string }[]): string | null {
  const names = trades.map((t) => t.trade.trim()).filter(Boolean);
  if (!names.length) return null;
  const shown = names.slice(0, TRADES_SHOWN).join(", ");
  const more = names.length - TRADES_SHOWN;
  return more > 0 ? `${shown} and ${more} more` : shown;
}

export function noticeView(options: Pick<WidgetOptions, "theme" | "ref">, reason: WidgetNoticeReason): WidgetView {
  return { kind: "notice", theme: options.theme, reason, homeHref: trackedPath("/", options.ref) };
}

/** The list for these options from the newest published posters (already filtered by country), or the "empty" notice. */
export function buildWidgetView({ options, posters, trade }: { options: WidgetOptions; posters: readonly PosterCard[]; trade?: WidgetTradeFilter }): WidgetView {
  const picked = pickOpenings(posters, { trade, limit: options.limit });
  if (!picked.length) return noticeView(options, "empty");
  // Posters loaded for a country filter are all in that country, so the first one names it.
  const countryName = options.country ? (picked[0]?.countryName ?? options.country) : null;
  const scope = [trade?.name, countryName].filter(Boolean).join(" · ") || null;
  return {
    kind: "list",
    theme: options.theme,
    scope,
    openings: picked.map((p) => ({
      id: p.id,
      title: p.title,
      href: trackedPath(p.href, options.ref),
      countryName: p.countryName,
      flag: flagSrc(p.countryCode),
      trades: tradesLine(p.trades),
      postedAt: p.publishedAt.toISOString(),
      posted: formatRelative(p.publishedAt),
    })),
    seeAllHref: trackedPath(options.country ? `/requirements?${new URLSearchParams({ country: options.country })}` : "/requirements", options.ref),
  };
}
