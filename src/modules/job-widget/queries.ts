import "server-only";

import { countryNames, loadPosterCountries, toPosterCard } from "@/components/public/requirements/data";
import type { SelectOption } from "@/components/shared/types";
import { getPublishedEntries } from "@/modules/content/queries";
import { COUNTRIES, tradeBySlug, TRADES } from "@/modules/seo-landing/registry";
import { isFeatureEnabled } from "@/modules/settings";

import type { WidgetOptions } from "./schemas";
import { buildWidgetView, noticeView, type WidgetView } from "./view";

/** With a trade filter, how many of the newest posters are checked for matching trade lines (as on the trade landing pages). */
const TRADE_SCAN = 48;

/**
 * The widget for these options: the newest published requirement posters, read with the same query and visibility
 * rules as /requirements (so it never shows anything that page would not), or a neutral notice while the widget or
 * the requirements page is switched off, or when nothing matches.
 */
export async function loadWidgetView(options: WidgetOptions): Promise<WidgetView> {
  // isFeatureEnabled rather than featureOn(): React's per-request cache does not run in route handlers, so
  // featureOn() would read the switches table once for every switch to answer for one.
  const [widgetOn, requirementsOn] = await Promise.all([isFeatureEnabled("site.job_widget"), isFeatureEnabled("site.requirements")]);
  if (!widgetOn || !requirementsOn) return noticeView(options, "unavailable");
  const trade = options.trade ? tradeBySlug(options.trade) : undefined;
  // The query and card mapping of loadPosterPage (behind /requirements), without its fallback to an empty page: a
  // failed load must reach the route's error branch (an uncached "unavailable" box), never a cached "no openings".
  const [result, names] = await Promise.all([
    getPublishedEntries("requirement_posts", { pageSize: trade ? TRADE_SCAN : options.limit, category: options.country ?? undefined }),
    countryNames(),
  ]);
  const posters = result.items.map((entry) => toPosterCard(entry, result.assets, names));
  return buildWidgetView({ options, posters, trade });
}

/** Choices for the Command Centre builder: every trade of the landing pages, and the Gulf countries plus any country with a live poster. */
export async function widgetBuilderChoices(): Promise<{ trades: SelectOption[]; countries: SelectOption[] }> {
  const [live, names] = await Promise.all([loadPosterCountries(), countryNames()]);
  const codes = new Set([...COUNTRIES.map((c) => c.countryCode), ...live.map((c) => c.code)]);
  const byLabel = (a: SelectOption, b: SelectOption) => a.label.localeCompare(b.label);
  return {
    trades: TRADES.map((t) => ({ value: t.slug, label: t.name })).sort(byLabel),
    countries: [...codes].map((code) => ({ value: code, label: names.get(code) ?? code })).sort(byLabel),
  };
}
