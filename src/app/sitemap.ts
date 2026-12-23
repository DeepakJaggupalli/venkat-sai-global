import type { MetadataRoute } from "next";

import { settle } from "@/components/public/server";
import type { CmsCollection } from "@/db/schema";
import { absoluteUrl } from "@/lib/env";
import { LEGAL_PAGE_PATHS } from "@/modules/content/collections";
import { getPublishedSlugs } from "@/modules/content/queries";
import { searchJobs } from "@/modules/jobs/queries";
import { parseJobSearchParams } from "@/modules/jobs/schemas";
import { featureForPath } from "@/config/feature-paths";
import { PRACTICE_TESTS, practiceTestPath, PRACTICE_TESTS_PATH } from "@/modules/practice-tests/content";
import { liveCombos } from "@/modules/seo-landing/openings";
import { CITIES, COUNTRIES, countryPath, GULF_SLUGS, JOBS_ABROAD_PATH, LOCAL, LOCAL_PAGE_PATH, tradePath, TRADE_JOBS_PATH, TRADES } from "@/modules/seo-landing/registry";
import { enabledFeatures } from "@/modules/settings/feature-gate";
import { listPublicCourses } from "@/modules/training/queries";

/**
 * sitemap.xml: static public routes + every published CMS page (services, industries, destinations, news, blog,
 * events, success stories, static/legal pages) + public jobs and training programmes via module queries.
 * Rendered per request (data changes constantly and the build must not need a database). Each source fails
 * independently: a broken source is logged and skipped, never a broken sitemap.
 */
export const dynamic = "force-dynamic";

const STATIC_ROUTES: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
  { path: "/", priority: 1, changeFrequency: "daily" },
  { path: "/jobs", priority: 0.9, changeFrequency: "hourly" },
  { path: "/requirements", priority: 0.9, changeFrequency: "daily" },
  { path: "/before-you-fly", priority: 0.8, changeFrequency: "monthly" },
  { path: "/arabic-for-work", priority: 0.7, changeFrequency: "monthly" },
  { path: "/send-cv", priority: 0.8, changeFrequency: "yearly" },
  { path: "/employers", priority: 0.9, changeFrequency: "monthly" },
  { path: "/employers/request", priority: 0.8, changeFrequency: "yearly" },
  { path: "/candidates", priority: 0.8, changeFrequency: "monthly" },
  { path: "/partners", priority: 0.8, changeFrequency: "monthly" },
  { path: "/agencies", priority: 0.8, changeFrequency: "monthly" },
  { path: "/internships", priority: 0.7, changeFrequency: "weekly" },
  { path: "/institutions", priority: 0.7, changeFrequency: "monthly" },
  { path: "/services", priority: 0.8, changeFrequency: "weekly" },
  { path: "/industries", priority: 0.7, changeFrequency: "weekly" },
  { path: "/global-reach", priority: 0.7, changeFrequency: "weekly" },
  { path: "/training", priority: 0.8, changeFrequency: "daily" },
  { path: "/book", priority: 0.7, changeFrequency: "weekly" },
  { path: PRACTICE_TESTS_PATH, priority: 0.6, changeFrequency: "monthly" },
  ...PRACTICE_TESTS.map((t) => ({ path: practiceTestPath(t.slug), priority: 0.5, changeFrequency: "monthly" as const })),
  { path: "/prepare", priority: 0.7, changeFrequency: "monthly" },
  { path: "/how-it-works", priority: 0.6, changeFrequency: "monthly" },
  { path: "/refer", priority: 0.5, changeFrequency: "monthly" },
  { path: "/about", priority: 0.7, changeFrequency: "monthly" },
  { path: "/success-stories", priority: 0.6, changeFrequency: "weekly" },
  { path: "/stories", priority: 0.5, changeFrequency: "weekly" },
  { path: "/news", priority: 0.6, changeFrequency: "daily" },
  { path: "/blog", priority: 0.5, changeFrequency: "weekly" },
  { path: "/events", priority: 0.6, changeFrequency: "daily" },
  { path: "/faqs", priority: 0.5, changeFrequency: "monthly" },
  { path: "/faqs/workers", priority: 0.5, changeFrequency: "weekly" },
  { path: "/contact", priority: 0.6, changeFrequency: "yearly" },
  { path: "/safe-recruitment", priority: 0.6, changeFrequency: "yearly" },
  { path: "/verify-certificate", priority: 0.4, changeFrequency: "yearly" },
  { path: "/verify-staff", priority: 0.5, changeFrequency: "yearly" },
  { path: "/check-my-offer", priority: 0.6, changeFrequency: "monthly" },
  { path: "/call-back", priority: 0.4, changeFrequency: "yearly" },
  { path: "/tools", priority: 0.6, changeFrequency: "monthly" },
  { path: "/tools/emigration-clearance", priority: 0.5, changeFrequency: "monthly" },
  { path: "/tools/english-for-work", priority: 0.5, changeFrequency: "monthly" },
  { path: "/tools/currency-converter", priority: 0.5, changeFrequency: "monthly" },
  { path: "/tools/time-converter", priority: 0.5, changeFrequency: "monthly" },
  { path: "/tools/savings-planner", priority: 0.5, changeFrequency: "monthly" },
  { path: "/tools/photo-checker", priority: 0.5, changeFrequency: "monthly" },
  { path: "/tools/compare-offers", priority: 0.5, changeFrequency: "monthly" },
  { path: "/tools/cv-maker", priority: 0.5, changeFrequency: "monthly" },
  { path: "/job-feed", priority: 0.4, changeFrequency: "daily" },
  { path: "/app", priority: 0.4, changeFrequency: "monthly" },
  { path: "/grievance", priority: 0.3, changeFrequency: "yearly" },
];

const CMS_COLLECTIONS: { collection: CmsCollection; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
  { collection: "services", priority: 0.8, changeFrequency: "monthly" },
  { collection: "industries", priority: 0.6, changeFrequency: "monthly" },
  { collection: "destinations", priority: 0.6, changeFrequency: "monthly" },
  { collection: "case_studies", priority: 0.5, changeFrequency: "yearly" },
  { collection: "news", priority: 0.5, changeFrequency: "yearly" },
  { collection: "blog_posts", priority: 0.5, changeFrequency: "yearly" },
  { collection: "events", priority: 0.5, changeFrequency: "weekly" },
  { collection: "pages", priority: 0.3, changeFrequency: "yearly" },
  { collection: "requirement_posts", priority: 0.7, changeFrequency: "weekly" },
];

const FIXED_PAGE_PATHS = new Set(Object.values(LEGAL_PAGE_PATHS));

/** Public jobs are paged through the job search API (public visibility rules live there). */
const JOB_PAGE_SIZE = 50;
const MAX_JOB_PAGES = 20;
const MAX_COURSE_PAGES = 10;

async function jobEntries(): Promise<MetadataRoute.Sitemap> {
  const out: MetadataRoute.Sitemap = [];
  for (let page = 1; page <= MAX_JOB_PAGES; page++) {
    const result = await searchJobs(parseJobSearchParams({ sort: "newest", page: String(page), pageSize: String(JOB_PAGE_SIZE) }), { kind: "public" });
    for (const job of result.items) {
      out.push({ url: absoluteUrl(`/jobs/${job.slug}`), lastModified: job.publishedAt ?? undefined, changeFrequency: "daily", priority: job.isFeatured ? 0.8 : 0.7 });
    }
    if (page >= result.pageCount) break;
  }
  return out;
}

async function courseEntries(): Promise<MetadataRoute.Sitemap> {
  const out: MetadataRoute.Sitemap = [];
  for (let page = 1; page <= MAX_COURSE_PAGES; page++) {
    const result = await listPublicCourses({}, { page, pageSize: 50, offset: (page - 1) * 50 });
    for (const course of result.items) {
      out.push({ url: absoluteUrl(`/training/${course.slug}`), lastModified: course.publishedAt ?? undefined, changeFrequency: "weekly", priority: 0.6 });
    }
    if (page >= result.pageCount) break;
  }
  return out;
}

/** Search landing pages: hubs, countries, Gulf cities, trades, the local page, and country + trade pairs with live openings. */
async function landingEntries(): Promise<MetadataRoute.Sitemap> {
  const reviewed = (d: string) => new Date(`${d}T00:00:00Z`);
  const combos = await liveCombos(COUNTRIES, TRADES);
  return [
    { url: absoluteUrl(JOBS_ABROAD_PATH), changeFrequency: "daily", priority: 0.9 },
    { url: absoluteUrl(TRADE_JOBS_PATH), changeFrequency: "weekly", priority: 0.8 },
    { url: absoluteUrl(LOCAL_PAGE_PATH), lastModified: reviewed(LOCAL.reviewedOn), changeFrequency: "weekly", priority: 0.8 },
    ...COUNTRIES.map((c) => ({ url: absoluteUrl(countryPath(c.slug)), lastModified: reviewed(c.reviewedOn), changeFrequency: "daily" as const, priority: GULF_SLUGS.has(c.slug) ? 0.9 : 0.7 })),
    ...CITIES.map((c) => ({ url: absoluteUrl(countryPath(c.slug)), lastModified: reviewed(c.reviewedOn), changeFrequency: "daily" as const, priority: 0.8 })),
    ...TRADES.map((t) => ({ url: absoluteUrl(tradePath(t.slug)), lastModified: reviewed(t.reviewedOn), changeFrequency: "daily" as const, priority: 0.8 })),
    ...[...combos].map((key) => ({ url: absoluteUrl(`${JOBS_ABROAD_PATH}/${key}`), changeFrequency: "daily" as const, priority: 0.7 })),
  ];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  // Switched-off features (Settings, Modules) are left out, so search engines are never sent to "page not found".
  const on = await enabledFeatures();
  const allowed = (path: string) => {
    const key = featureForPath(path);
    return !key || on.has(key);
  };
  const [cms, jobs, courses, landing] = await Promise.all([
    Promise.all(
      CMS_COLLECTIONS.map(async ({ collection, priority, changeFrequency }) => {
        const slugs = await settle(`sitemap.${collection}`, () => getPublishedSlugs(collection), []);
        return slugs
          // Static pages without a fixed route (no catch-all page exists) are left out to avoid listing 404s.
          .filter((s) => s.path && s.path.startsWith("/") && (collection !== "pages" || FIXED_PAGE_PATHS.has(s.path)))
          .map((s) => ({ url: absoluteUrl(s.path), lastModified: s.contentUpdatedAt, changeFrequency, priority }));
      }),
    ),
    settle("sitemap.jobs", jobEntries, []),
    settle("sitemap.courses", courseEntries, []),
    on.has("site.landing_pages") ? settle("sitemap.landing", landingEntries, []) : Promise.resolve([]),
  ]);

  const seen = new Set<string>();
  const entries: MetadataRoute.Sitemap = [];
  const push = (entry: MetadataRoute.Sitemap[number]) => {
    if (seen.has(entry.url) || !allowed(new URL(entry.url).pathname)) return;
    seen.add(entry.url);
    entries.push(entry);
  };
  STATIC_ROUTES.forEach((r) => push({ url: absoluteUrl(r.path), lastModified: now, changeFrequency: r.changeFrequency, priority: r.priority }));
  landing.forEach(push);
  cms.flat().forEach(push);
  jobs.forEach(push);
  courses.forEach(push);
  return entries;
}
