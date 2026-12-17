import { ExternalLink, MessageSquareQuote, Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { StoryAdminCard } from "@/components/admin/worker-stories/story-admin-card";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { env } from "@/lib/env";
import { parsePage, sp as pick, type SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { countPublicStories } from "@/modules/worker-stories/queries";
import { isStoryTab, STORIES_ADMIN_PATH, STORIES_PATH, STORY_TAB_LABELS, STORY_TABS, type StoryTab } from "@/modules/worker-stories/rules";
import { listStoriesForStaff, storyCounts } from "@/modules/worker-stories/service";

export const metadata: Metadata = { title: "Worker stories" };

const tabHref = (tab: StoryTab) => `${STORIES_ADMIN_PATH}?tab=${tab}`;
const OUTLINE =
  "inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-white px-5 text-sm font-semibold text-foreground hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const EMPTY: Record<StoryTab, { title: string; description: string }> = {
  pending: { title: "No stories to approve", description: "Stories that placed workers send from their account or their check-in link wait here until you approve them." },
  waiting: { title: "Nothing waiting for a worker", description: "When you suggest a wording change, the story waits here until the worker agrees or keeps their own words." },
  live: { title: "No stories on the website yet", description: "Approved stories show on the pages you tick: the Worker stories page, a trade page or the country page." },
  approved_hidden: { title: "Nothing here", description: "Approved stories that are not on any page are listed here. Tick a page to show one." },
  closed: { title: "Nothing here", description: "Rejected stories and stories the worker removed are kept here for a while, then deleted." },
};

/**
 * /admin/reviews/stories (candidates.manage, also checked by the reviews layout): worker stories by tab. To approve,
 * Waiting for worker (a suggested wording), On the website, Approved not shown, Not shown (rejected or removed by the
 * worker).
 */
export default async function WorkerStoriesAdminPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("candidates.manage");
  await requireFeature("site.worker_stories");
  const sp = await searchParams;
  // onWebsite: stories on /stories right now.
  const [counts, onWebsite, reviewsOn] = await Promise.all([storyCounts(ctx), countPublicStories(), featureOn("site.worker_reviews")]);
  const requested = pick(sp, "tab");
  const tab: StoryTab = isStoryTab(requested) ? requested : counts.pending > 0 || counts.live === 0 ? "pending" : "live";
  const page = parsePage(sp, { defaultSize: 20, maxSize: 50 });
  const list = await listStoriesForStaff(ctx, tab, page);
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Worker stories"
        description="Placed workers share their story in their own words, with their permission. Read each one, fix typing mistakes only, and choose where it shows. A story the worker removes comes off the website at once."
        actions={
          <div className="flex flex-wrap gap-2">
            {reviewsOn ? (
              <Link href="/admin/reviews" className={OUTLINE}>
                <Star className="size-4" aria-hidden="true" />
                Worker reviews
              </Link>
            ) : null}
            {onWebsite > 0 ? (
              <Link href={STORIES_PATH} target="_blank" rel="noopener" className={OUTLINE}>
                <ExternalLink className="size-4" aria-hidden="true" />
                See them on the website
                <span className="sr-only"> (opens in a new tab)</span>
              </Link>
            ) : null}
          </div>
        }
      />
      <LinkTabs label="Worker story sections" activeHref={tabHref(tab)} items={STORY_TABS.map((t) => ({ href: tabHref(t), label: STORY_TAB_LABELS[t], count: counts[t] }))} />
      <h2 className="sr-only">{STORY_TAB_LABELS[tab]}</h2>
      {list.items.length ? (
        <div className="space-y-6">
          <ul className="grid gap-4 lg:grid-cols-2" aria-label={STORY_TAB_LABELS[tab]}>
            {list.items.map((story) => (
              <li key={story.id}>
                <StoryAdminCard story={story} timeZone={timeZone} />
              </li>
            ))}
          </ul>
          <Pagination
            pathname={STORIES_ADMIN_PATH}
            searchParams={{ tab, ...(page.page > 1 ? { page: String(page.page) } : {}) }}
            page={list.page}
            pageCount={list.pageCount}
            total={list.total}
            pageSize={list.pageSize}
            itemLabel="stories"
          />
        </div>
      ) : (
        <EmptyState icon={<MessageSquareQuote />} title={EMPTY[tab].title} description={EMPTY[tab].description} />
      )}
    </div>
  );
}
