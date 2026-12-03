import "server-only";

import { cache } from "react";

import { settle } from "@/components/public/server";
import { loadPosterPage, type PosterCard } from "@/components/public/requirements/data";
import { searchJobs } from "@/modules/jobs/queries";
import { parseJobSearchParams } from "@/modules/jobs/schemas";
import type { JobCard } from "@/modules/jobs/types";
import { listJobCategories } from "@/modules/taxonomy/queries";

import { CITIES, COUNTRIES, countryPath, JOBS_ABROAD_PATH, keywordMatches, LOCAL_PAGE_PATH, TRADE_JOBS_PATH, tradePath, TRADES } from "./registry";

/**
 * Live openings for a landing page: published requirement posters (filtered by country and by the trade's poster
 * keywords) and public jobs (filtered by country and the trade's job categories). Every source fails on its own
 * (an empty list), so a landing page never breaks because a listing is down.
 */

export type Openings = { posters: PosterCard[]; jobs: JobCard[]; total: number };

const POSTER_LIMIT = 48;
const JOB_LIMIT = 12;

function posterMatches(p: PosterCard, keywords: readonly string[]): boolean {
  if (!keywords.length) return true;
  return keywordMatches([p.title, ...p.trades.map((t) => t.trade)].join(" "), keywords);
}

async function categoryIds(slugs: readonly string[]): Promise<string[]> {
  if (!slugs.length) return [];
  const all = await settle("job_categories", () => listJobCategories(), []);
  const wanted = new Set(slugs);
  return all.filter((c) => wanted.has(c.slug)).map((c) => c.id);
}

/** Cached per request on plain values, so generateMetadata and the page share one load. */
const loadCached = cache(async (countryCode: string, categories: string, keywords: string): Promise<Openings> =>
  load({ countryCode: countryCode || undefined, categorySlugs: categories ? categories.split(",") : [], posterKeywords: keywords ? keywords.split(",") : [] }),
);

export function loadOpenings(opts: { countryCode?: string; categorySlugs?: readonly string[]; posterKeywords?: readonly string[] }): Promise<Openings> {
  return loadCached(opts.countryCode ?? "", (opts.categorySlugs ?? []).join(","), (opts.posterKeywords ?? []).join(","));
}

async function load(opts: { countryCode?: string; categorySlugs?: readonly string[]; posterKeywords?: readonly string[] }): Promise<Openings> {
  const tradeFilter = Boolean(opts.categorySlugs?.length || opts.posterKeywords?.length);
  const ids = opts.categorySlugs?.length ? await categoryIds(opts.categorySlugs) : [];
  const params: Record<string, string | string[]> = { sort: "newest", pageSize: String(JOB_LIMIT) };
  if (opts.countryCode) params.country = opts.countryCode;
  if (ids.length) params.category = ids;
  const [posterPage, jobs] = await Promise.all([
    settle("landing.posters", () => loadPosterPage({ country: opts.countryCode, pageSize: POSTER_LIMIT }), null),
    // A trade with no matching job category shows no jobs rather than every job.
    tradeFilter && opts.categorySlugs?.length && !ids.length ? Promise.resolve(null) : settle("landing.jobs", () => searchJobs(parseJobSearchParams(params), { kind: "public" }), null),
  ]);
  const posters = (posterPage?.items ?? []).filter((p) => posterMatches(p, opts.posterKeywords ?? []));
  const jobItems = (jobs?.items ?? []) as JobCard[];
  return { posters, jobs: jobItems, total: posters.length + jobItems.length };
}

/**
 * "<country>/<trade>" pairs that have at least one live opening (for the sitemap: empty pairs are noindex and left out).
 * One load of posters and jobs, matched in memory.
 */
export async function liveCombos(countries: readonly { slug: string; countryCode: string }[], trades: readonly { slug: string; categorySlugs: readonly string[]; posterKeywords: readonly string[] }[]): Promise<Set<string>> {
  const [posterPage, jobs, categories] = await Promise.all([
    settle("landing.posters.all", () => loadPosterPage({ pageSize: 100 }), null),
    settle("landing.jobs.all", () => searchJobs(parseJobSearchParams({ sort: "newest", pageSize: "50" }), { kind: "public" }), null),
    settle("job_categories", () => listJobCategories(), []),
  ]);
  const slugById = new Map(categories.map((c) => [c.id, c.slug]));
  const out = new Set<string>();
  for (const country of countries) {
    for (const trade of trades) {
      const cats = new Set(trade.categorySlugs);
      const poster = (posterPage?.items ?? []).some((p) => p.countryCode === country.countryCode && posterMatches(p, trade.posterKeywords));
      const job = ((jobs?.items ?? []) as JobCard[]).some((j) => j.location.countryCode === country.countryCode && j.category && cats.has(slugById.get(j.category.id) ?? ""));
      if (poster || job) out.add(`${country.slug}/${trade.slug}`);
    }
  }
  return out;
}

/** Every landing page path: hubs, countries, Gulf cities, trades, Visakhapatnam and the country-trade pages with openings. */
export async function landingPaths(): Promise<string[]> {
  const combos = await liveCombos(COUNTRIES, TRADES);
  return [
    JOBS_ABROAD_PATH,
    TRADE_JOBS_PATH,
    LOCAL_PAGE_PATH,
    ...COUNTRIES.map((c) => countryPath(c.slug)),
    ...CITIES.map((c) => countryPath(c.slug)),
    ...TRADES.map((t) => tradePath(t.slug)),
    ...[...combos].map((key) => `${JOBS_ABROAD_PATH}/${key}`),
  ];
}
