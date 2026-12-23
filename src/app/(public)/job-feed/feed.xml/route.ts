import { z } from "zod";

import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { getRequestMeta } from "@/lib/request";
import { cachedFeedXml } from "@/modules/job-feed/cache";
import { JOB_FEED_SITE_KEYS, jobFeedSite } from "@/modules/job-feed/sites";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /job-feed/feed.xml (optional ?site=jooble|careerjet|talent|adzuna): the open published requirement posters and
 * jobs for free job sites. 404 while site.job_feed (or the site's own copy) is off or for any other parameter.
 * No personal data; rate limited per IP hash; built from the in-memory cache.
 */

const RATE_LIMIT_PER_HOUR = 120;

const querySchema = z.strictObject({ site: z.enum(JOB_FEED_SITE_KEYS).optional() });

const notFound = () => new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });

export async function GET(request: Request): Promise<Response> {
  if (await featureOff("site.job_feed")) return notFound();
  const params = new URL(request.url).searchParams;
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length) return notFound();
  const parsed = querySchema.safeParse(Object.fromEntries(params));
  if (!parsed.success) return notFound();
  const site = parsed.data.site ?? null;
  if (site && (await featureOff(jobFeedSite(site).feature))) return notFound();

  const meta = await getRequestMeta();
  const limited = await rateLimit(`job-feed:${meta.ipHash ?? "unknown"}`, RATE_LIMIT_PER_HOUR, 3600);
  if (!limited.allowed) return new Response("Too many requests. Please try again later.", { status: 429, headers: { "Retry-After": "3600", "X-Robots-Tag": "noindex" } });

  try {
    const { xml, ttlSeconds } = await cachedFeedXml(site);
    return new Response(xml, {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": `public, max-age=300, s-maxage=${ttlSeconds}`,
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (error) {
    logger.warn("job-feed: feed not built", { error, site });
    return new Response("The job feed is not available right now. Please try again later.", { status: 503, headers: { "Retry-After": "300", "X-Robots-Tag": "noindex" } });
  }
}
