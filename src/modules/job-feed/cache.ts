import "server-only";

import { BRAND } from "@/config/site";
import { absoluteUrl } from "@/lib/env";
import { getSetting } from "@/modules/settings";

import { loadFeedItems, loadFeedSources, type FeedItem, type FeedSources } from "./items";
import { jobFeedSite, type JobFeedSiteKey } from "./sites";
import { renderFeedXml } from "./xml";

/**
 * In-memory cache of the job feed (per server instance): the items and each XML copy ("all" or one site) are built at
 * most once per `job_feed.cache_minutes`. The key includes the source switches and the item limit, so turning
 * posters, jobs or salaries off takes effect on the next request. A failed build is dropped, never cached.
 */

type Entry = { expiresAt: number; value: Promise<unknown> };

const store = new Map<string, Entry>();

function remember<T>(key: string, ttlMs: number, build: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && hit.expiresAt > now) return hit.value as Promise<T>;
  // The store holds a handful of entries; old builds are dropped as new ones start.
  for (const [k, entry] of store) if (entry.expiresAt <= now) store.delete(k);
  const value = build();
  store.set(key, { expiresAt: now + ttlMs, value });
  value.catch(() => {
    if (store.get(key)?.value === value) store.delete(key);
  });
  return value;
}

const sourcesKey = (s: FeedSources): string => `${s.posters ? "p" : ""}${s.jobs ? "j" : ""}${s.salary ? "s" : ""}:${s.maxItems}`;

export type CachedFeed = { items: FeedItem[]; builtAt: Date; ttlSeconds: number };

/** The open feed items (cached). */
export async function cachedFeedItems(): Promise<CachedFeed> {
  const [sources, minutes] = await Promise.all([loadFeedSources(), getSetting("job_feed.cache_minutes")]);
  const ttlSeconds = minutes * 60;
  const built = await remember(`items|${sourcesKey(sources)}`, ttlSeconds * 1000, async () => ({ items: await loadFeedItems(sources), builtAt: new Date() }));
  return { ...built, ttlSeconds };
}

/** The XML feed: the main copy (`site` null) or one site's copy with tagged apply links (cached). */
export async function cachedFeedXml(site: JobFeedSiteKey | null): Promise<{ xml: string; ttlSeconds: number }> {
  const feed = await cachedFeedItems();
  const xml = await remember(`xml|${site ?? "all"}|${feed.builtAt.getTime()}`, feed.ttlSeconds * 1000, async () =>
    renderFeedXml(feed.items, { siteName: BRAND.name, siteUrl: absoluteUrl("/"), builtAt: feed.builtAt, utmSource: site ? jobFeedSite(site).utmSource : null }),
  );
  return { xml, ttlSeconds: feed.ttlSeconds };
}
