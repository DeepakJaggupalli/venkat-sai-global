import type { FeatureKey } from "@/config/features";

/**
 * The free job sites that can read the job feed (client-safe). Each site gets its own copy of the feed at
 * `?site=<key>` so its apply links carry `utm_source=<key>`; each copy has its own switch. Only the sites' home
 * pages are listed: how and whether a site accepts a feed is up to that site.
 */

export const JOB_FEED_PATH = "/job-feed/feed.xml";
export const JOB_FEED_LIST_PATH = "/job-feed";

export const JOB_FEED_SITE_KEYS = ["jooble", "careerjet", "talent", "adzuna"] as const;
export type JobFeedSiteKey = (typeof JOB_FEED_SITE_KEYS)[number];

export type JobFeedSite = { key: JobFeedSiteKey; label: string; feature: FeatureKey; homeUrl: string; utmSource: string };

export const JOB_FEED_SITES: readonly JobFeedSite[] = [
  { key: "jooble", label: "Jooble", feature: "job_feed.jooble", homeUrl: "https://jooble.org", utmSource: "jooble" },
  { key: "careerjet", label: "Careerjet", feature: "job_feed.careerjet", homeUrl: "https://www.careerjet.com", utmSource: "careerjet" },
  { key: "talent", label: "Talent.com", feature: "job_feed.talent", homeUrl: "https://www.talent.com", utmSource: "talent" },
  { key: "adzuna", label: "Adzuna", feature: "job_feed.adzuna", homeUrl: "https://www.adzuna.com", utmSource: "adzuna" },
];

export function jobFeedSite(key: JobFeedSiteKey): JobFeedSite {
  return JOB_FEED_SITES.find((s) => s.key === key)!;
}

/** Path of one site's copy of the feed (or the main feed without a key). */
export function jobFeedPath(site?: JobFeedSiteKey | null): string {
  return site ? `${JOB_FEED_PATH}?site=${site}` : JOB_FEED_PATH;
}
