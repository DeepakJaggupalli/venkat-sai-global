import "server-only";

import { settle } from "@/components/public/server";
import { loadPosterPage } from "@/components/public/requirements/data";
import { searchJobs } from "@/modules/jobs/queries";
import { parseJobSearchParams } from "@/modules/jobs/schemas";
import type { JobCard } from "@/modules/jobs/types";

import { comboPath, countryByCode, countryPath, JOBS_ABROAD_PATH, keywordMatches, LOCAL_PAGE_PATH, tradePath, TRADES } from "./registry";

/** Public paths that changed since `since`: new requirement posters and jobs, and the landing pages that list them. */
export async function recentlyChangedPaths(since: Date): Promise<string[]> {
  const [posters, jobs] = await Promise.all([
    settle("indexnow.posters", () => loadPosterPage({ pageSize: 100 }), null),
    settle("indexnow.jobs", () => searchJobs(parseJobSearchParams({ sort: "newest", pageSize: "50" }), { kind: "public" }), null),
  ]);
  const paths = new Set<string>();
  for (const p of posters?.items ?? []) {
    if (p.publishedAt < since) continue;
    paths.add(p.href);
    const country = countryByCode(p.countryCode);
    if (country) paths.add(countryPath(country.slug));
    for (const t of TRADES) {
      if (!keywordMatches([p.title, ...p.trades.map((x) => x.trade)].join(" "), t.posterKeywords)) continue;
      paths.add(tradePath(t.slug));
      if (country) paths.add(comboPath(country.slug, t.slug));
    }
  }
  for (const j of ((jobs?.items ?? []) as JobCard[])) {
    if (!j.publishedAt || new Date(j.publishedAt) < since) continue;
    paths.add(`/jobs/${j.slug}`);
    const country = countryByCode(j.location.countryCode);
    if (country) paths.add(countryPath(country.slug));
  }
  if (paths.size) {
    paths.add("/requirements");
    paths.add("/jobs");
    paths.add(JOBS_ABROAD_PATH);
    paths.add(LOCAL_PAGE_PATH);
  }
  return [...paths];
}
