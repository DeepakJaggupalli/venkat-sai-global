import "server-only";

import { loadPosterCountries, loadPosterPage } from "@/components/public/requirements/data";
import { getSetting } from "@/modules/settings";

/**
 * What the bot offers to pick: the trades in telegram_alerts.trades (blank = the trades on the open requirement
 * posters), at most 30, and the destination countries of the published posters. Workers pick up to
 * TELEGRAM_MAX_CHOICES of each; nothing picked = any.
 */

export const MAX_TRADES_OFFERED = 30;

function uniqueTrades(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const trade = value.trim().replace(/\s+/g, " ").slice(0, 40);
    const key = trade.toLowerCase();
    if (!trade || seen.has(key)) continue;
    seen.add(key);
    out.push(trade);
    if (out.length >= MAX_TRADES_OFFERED) break;
  }
  return out;
}

/** The trade buttons, in order (display text; the stored value is its lower case). */
export async function botTrades(): Promise<string[]> {
  const saved = await getSetting("telegram_alerts.trades");
  const own = uniqueTrades(saved.split(","));
  if (own.length) return own;
  const page = await loadPosterPage({ pageSize: 100 });
  return uniqueTrades(page.items.flatMap((poster) => poster.trades.map((t) => t.trade))).sort((a, b) => a.localeCompare(b));
}

export function tradeValue(trade: string): string {
  return trade.trim().toLowerCase();
}

/** The country buttons: destinations of the published requirement posters. */
export async function botCountries(): Promise<{ code: string; name: string }[]> {
  return loadPosterCountries();
}
