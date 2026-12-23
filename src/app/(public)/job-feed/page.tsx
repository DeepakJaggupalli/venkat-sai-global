import { BriefcaseBusiness, Rss } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHero } from "@/components/public/page-hero";
import { buildPageMetadata } from "@/components/public/server";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDate } from "@/lib/format";
import { cachedFeedItems } from "@/modules/job-feed/cache";
import type { FeedItem } from "@/modules/job-feed/items";
import { JOB_FEED_LIST_PATH, JOB_FEED_PATH } from "@/modules/job-feed/sites";
import { requireFeature } from "@/modules/settings/feature-gate";
import { loadCaptionLines } from "@/modules/social/captions";

export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata({
    title: "Open jobs list",
    description: "A plain list of our open overseas job requirements and jobs with trade, country, salary when published and closing date. Free to apply.",
    path: JOB_FEED_LIST_PATH,
  });
}

function place(item: FeedItem): string | null {
  return [item.city, item.countryName ?? item.countryCode].filter(Boolean).join(", ") || null;
}

function FeedRow({ item }: { item: FeedItem }) {
  const where = place(item);
  return (
    <li className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <h3 className="font-heading text-base font-semibold text-foreground">
        <Link href={item.url} className="rounded-sm underline-offset-4 hover:underline">
          {item.title}
        </Link>
      </h3>
      <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {item.trade ? (
          <div className="flex gap-1.5">
            <dt className="text-muted-foreground">Trade:</dt>
            <dd className="text-foreground">{item.trade}</dd>
          </div>
        ) : null}
        {where ? (
          <div className="flex gap-1.5">
            <dt className="text-muted-foreground">Place:</dt>
            <dd className="text-foreground">{where}</dd>
          </div>
        ) : null}
        {item.salary ? (
          <div className="flex gap-1.5">
            <dt className="text-muted-foreground">Salary:</dt>
            <dd className="text-foreground">{item.salary}</dd>
          </div>
        ) : null}
        <div className="flex gap-1.5">
          <dt className="text-muted-foreground">Posted:</dt>
          <dd className="text-foreground">{formatDate(item.postedAt, { timeZone: "UTC" })}</dd>
        </div>
        {item.closesAt ? (
          <div className="flex gap-1.5">
            <dt className="text-muted-foreground">Apply by:</dt>
            <dd className="text-foreground">{formatDate(`${item.closesAt}T00:00:00Z`, { timeZone: "UTC" })}</dd>
          </div>
        ) : null}
      </dl>
    </li>
  );
}

/** /job-feed: the same open items as the XML feed for free job sites, as a plain list. */
export default async function JobFeedListPage() {
  await requireFeature("job_feed.list_page");
  const [feed, lines] = await Promise.all([cachedFeedItems(), loadCaptionLines()]);
  const registration = lines.registrationLine.trim();

  return (
    <>
      <PageHero
        eyebrow="Jobs abroad"
        title="Open jobs list"
        intro="Every open requirement and job we have published, in one plain list. Open a job to read it in full and apply."
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Open jobs list" }]}
      />
      <div className="container-page space-y-6 pb-12 sm:pb-16">
        <div className="space-y-1 rounded-xl border border-border bg-surface-subtle p-4 text-sm">
          <p className="font-medium text-foreground">{lines.noFeeLine}</p>
          {registration ? <p className="text-muted-foreground">{registration}</p> : null}
        </div>
        <p className="text-sm text-muted-foreground">
          <Rss aria-hidden="true" className="mr-1.5 inline size-4 align-text-bottom" />
          For job sites: the same list as an{" "}
          <a href={JOB_FEED_PATH} className="font-medium text-teal-strong underline underline-offset-4">
            XML job feed
          </a>
          .
        </p>
        {feed.items.length ? (
          <section aria-labelledby="job-feed-list-title">
            <h2 id="job-feed-list-title" className="sr-only">
              Open jobs ({feed.items.length})
            </h2>
            <ul className="grid gap-3">
              {feed.items.map((item) => (
                <FeedRow key={`${item.kind}-${item.ref}`} item={item} />
              ))}
            </ul>
          </section>
        ) : (
          <EmptyState icon={<BriefcaseBusiness />} titleAs="h2" title="No open jobs right now" description="New requirements and jobs appear here as soon as they are published." />
        )}
      </div>
    </>
  );
}
