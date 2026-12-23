# Job feed for free job sites (`site.job_feed`)

One public XML feed of the open published requirement posters and jobs, in the common `<source><job>` layout that
free job sites such as Jooble, Careerjet, Talent.com and Adzuna read, plus a plain list page of the same items.
Whether a site accepts the feed is up to that site. English only (like the other public job pages). No schema.

## What goes in

- **Requirement posters** (only while `site.requirements` is on): published CMS `requirement_posts` still inside the
  JobPosting validity window (`posterValidThrough` in `src/modules/recruitment-posters/job-posting.ts`: the apply-by
  day, else published + 30 days). Mapped with `toPosterCard` (src/components/public/requirements/data.ts).
- **Jobs** (only while `site.job_board` is on): `publicJobConditions(await loadJobVisibilityFlags())`, the one public
  rule (published, live, not expired, not deleted, organisation rules, service switches).
- Expired, private and draft items are never included. No personal data.
- **Salary** only while `job_feed.salary` is on and only when published (poster trade lines as written with their
  currency; jobs with `salaryVisible`, an amount and a currency through `formatSalaryRange`). Never converted or added.
- **Company**: the poster's company or the job's organisation when named and not confidential, else Venkat Sai Global.
- **Description**: plain text (job HTML stripped by `stripHtml`), at most 4000 characters, then the recruiting agent
  line (verified, in-date agent only), then the no-fee line (always) and the registration line (only when set in
  Social captions; never invented), from `loadCaptionLines()`.

## Files

| File | What it holds |
| --- | --- |
| `sites.ts` | Client-safe: `JOB_FEED_PATH`, `JOB_FEED_LIST_PATH`, `JOB_FEED_SITE_KEYS`, `JOB_FEED_SITES` (label, switch, home page, utm_source), `jobFeedSite`, `jobFeedPath`. |
| `text.ts` | Pure: `feedText` (tidy text, drop characters XML cannot carry), `stripHtml`. |
| `items.ts` | Server-only: `FeedItem`, `loadFeedSources()`, `loadFeedItems(sources?)` (newest first, at most `job_feed.max_items`). |
| `xml.ts` | Pure: `renderFeedXml(items, { siteName, siteUrl, builtAt, utmSource })` (CDATA text, ISO dates, utm tags on a site copy). |
| `cache.ts` | Server-only in-memory cache per instance: `cachedFeedItems()`, `cachedFeedXml(site)`; built once per `job_feed.cache_minutes`, keyed by the source switches; a failed build is never cached. |

UI: `src/app/(public)/job-feed/feed.xml/route.ts` (feed; `?site=<key>` copy; 404 when off or for any other parameter;
120 requests an hour per IP hash), `src/app/(public)/job-feed/page.tsx` (list, `job_feed.list_page`),
`src/app/admin/job-feed/` (content.view: address, count, per-site rows with on/off through `setFlagEnabledAction`,
which needs settings.flags and is audited).

## Switches and settings

`site.job_feed`; `job_feed.list_page`, `job_feed.salary`, `job_feed.jooble`, `job_feed.careerjet`, `job_feed.talent`,
`job_feed.adzuna`. Settings group "Job feed": `job_feed.cache_minutes` (30, 5..1440), `job_feed.max_items`
(500, 50..2000).
