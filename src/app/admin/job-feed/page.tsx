import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";

import { Callout } from "@/components/shared/callout";
import { CopyButton } from "@/components/shared/copy-button";
import { KeyValueList } from "@/components/shared/key-value-list";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { absoluteUrl } from "@/lib/env";
import { formatDateTime } from "@/lib/format";
import { logger } from "@/lib/logger";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { cachedFeedItems, type CachedFeed } from "@/modules/job-feed/cache";
import { JOB_FEED_LIST_PATH, JOB_FEED_PATH, JOB_FEED_SITES, jobFeedPath } from "@/modules/job-feed/sites";
import { isFeatureEnabled } from "@/modules/settings";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { loadCaptionLines } from "@/modules/social/captions";

import { JobFeedSiteSwitch } from "./_components/site-switch";

export const metadata: Metadata = { title: "Job feed" };

const SETTINGS_HREF = "/admin/settings#group-job-feed";
const CAPTIONS_HREF = "/admin/social/captions";

async function loadFeed(): Promise<CachedFeed | null> {
  try {
    return await cachedFeedItems();
  } catch (error) {
    logger.warn("job-feed: admin count unavailable", { error });
    return null;
  }
}

function AddressRow({ url, label }: { url: string; label: string }) {
  return (
    <div className="flex min-w-0 items-center gap-1">
      <code className="min-w-0 break-all rounded bg-surface-subtle px-2 py-1 text-xs">{url}</code>
      <CopyButton value={url} label={label} />
    </div>
  );
}

/**
 * /admin/job-feed (content.view): the feed address for free job sites, what is in it now, and one row per site with
 * its own copy (tagged apply links), its on/off switch (settings.flags, audited) and how to submit it.
 */
export default async function JobFeedAdminPage() {
  const ctx = await requireStaff("content.view");
  await requireFeature("site.job_feed");
  const canToggle = staffCan(ctx, "settings.flags");
  const [feed, lines, listOn, salaryOn, siteStates] = await Promise.all([
    loadFeed(),
    loadCaptionLines(),
    featureOn("job_feed.list_page"),
    featureOn("job_feed.salary"),
    Promise.all(JOB_FEED_SITES.map((s) => isFeatureEnabled(s.feature))),
  ]);
  const feedUrl = absoluteUrl(JOB_FEED_PATH);
  const posters = feed?.items.filter((i) => i.kind === "requirement").length ?? 0;
  const jobs = feed?.items.filter((i) => i.kind === "job").length ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Job feed"
        description="One XML feed of the open published requirement posters and jobs that free job sites such as Jooble, Careerjet, Talent.com and Adzuna can read. Expired, private and draft items are never in it. Every job text ends with the no-fee line and our registration line."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Job feed" }]}
        actions={[
          { label: "Job feed settings", href: SETTINGS_HREF, variant: "outline" },
          ...(listOn ? [{ label: "Open the list page", href: JOB_FEED_LIST_PATH, variant: "outline" as const, external: true }] : []),
        ]}
      />

      {lines.registrationLine.trim() ? null : (
        <Callout tone="warning" title="The registration line is blank" action={{ label: "Open Social captions", href: CAPTIONS_HREF, variant: "outline" }}>
          The feed prints our licence or registration line only when it is filled in under Social captions. Until then each job text carries the no-fee line only.
        </Callout>
      )}
      {feed ? null : (
        <Callout tone="warning" title="The feed could not be built just now">
          The count below is unavailable. Job sites get a short &quot;try again later&quot; answer until the next build works.
        </Callout>
      )}

      <SectionCard title="Feed address" description="Give this address to a job site, or use the site's own copy below so you can see visits from that site.">
        <div className="space-y-4">
          <AddressRow url={feedUrl} label="feed address" />
          <KeyValueList
            columns={3}
            items={[
              { label: "In the feed now", value: feed ? `${feed.items.length} (${posters} requirement posters, ${jobs} jobs)` : "Not available" },
              { label: "Built", value: feed ? formatDateTime(feed.builtAt) : null, hint: feed ? `Rebuilt after ${Math.round(feed.ttlSeconds / 60)} minutes` : undefined },
              { label: "Salaries", value: salaryOn ? "Included when published, with their currency" : "Left out (switch off)" },
            ]}
          />
        </div>
      </SectionCard>

      <SectionCard title="Job sites" description="Each site gets its own copy of the feed. Switching a copy off makes that address answer page not found." flush>
        <ul className="divide-y divide-border">
          {JOB_FEED_SITES.map((site, i) => {
            const on = siteStates[i]!;
            return (
              <li key={site.key} className="space-y-3 px-4 py-4 sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <h3 className="font-heading text-base font-semibold">{site.label}</h3>
                    <StatusBadge size="sm" tone={on ? "success" : "neutral"}>
                      {on ? "On" : "Off"}
                    </StatusBadge>
                  </div>
                  <JobFeedSiteSwitch feature={site.feature} label={site.label} checked={on} disabled={!canToggle} />
                </div>
                <AddressRow url={absoluteUrl(jobFeedPath(site.key))} label={`${site.label} feed address`} />
                <p className="text-sm text-muted-foreground">
                  Open the site, find its page for employers or job feeds, and send this address. The site decides whether to accept it.{" "}
                  <a href={site.homeUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-teal-strong underline-offset-2 hover:underline">
                    {site.label} home page
                    <ExternalLink aria-hidden="true" className="size-3.5" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                </p>
              </li>
            );
          })}
        </ul>
      </SectionCard>
      {canToggle ? null : <p className="text-sm text-muted-foreground">Switching a site on or off needs the permission to change modules (settings.flags).</p>}
    </div>
  );
}
