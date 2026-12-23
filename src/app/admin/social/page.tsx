import { Share2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterChips, FilterPendingRegion, FilterScope, FilterSelect } from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { SOCIAL_CHANNELS, SOCIAL_POST_STATUSES } from "@/db/schema/social-posts";
import { env } from "@/lib/env";
import { parsePage, type SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { countSocialPostsByStatus, listSocialPosts } from "@/modules/social/queries";
import { isSocialOAuthAccount, SOCIAL_CHANNEL_LABELS, SOCIAL_CHANNEL_SWITCH, SOCIAL_PATHS, SOCIAL_SOURCE_LABELS, SOCIAL_STATUS_LABELS, socialItemAdminHref } from "@/modules/social/rules";
import { parseSocialLogSearch } from "@/modules/social/schemas";

import { SocialPostsTable } from "./_components/posts-table";

export const metadata: Metadata = { title: "Posted to" };

const STATUS_OPTIONS = SOCIAL_POST_STATUSES.map((value) => ({ value, label: SOCIAL_STATUS_LABELS[value] }));

/**
 * Posted to: every post to Facebook, Instagram, Telegram and Google, newest first, with the link to the live post, the
 * reason of a failure or skip, and Retry / Cancel (content.publish). x4's item cards link here with sourceType+sourceId.
 */
export default async function SocialPostedToPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("social.posting");
  const ctx = await requireStaff("content.view");
  const raw = await searchParams;
  const search = parseSocialLogSearch(raw);
  const [result, counts, on] = await Promise.all([listSocialPosts(search, parsePage(raw, { defaultSize: 25 })), countSocialPostsByStatus(), enabledFeatures()]);
  // The optional channels (Google Business Profile, LinkedIn) are offered as filters only while their switch is on.
  const channelOptions = SOCIAL_CHANNELS.filter((value) => !isSocialOAuthAccount(value) || on.has(SOCIAL_CHANNEL_SWITCH[value])).map((value) => ({
    value,
    label: SOCIAL_CHANNEL_LABELS[value],
  }));
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const canPublish = staffCan(ctx, "content.publish");
  const canAccounts = staffCan(ctx, "settings.view");
  const filtered = Boolean(search.channel || search.status || search.sourceType || search.sourceId);
  const oneItem = search.sourceType && search.sourceId ? { type: search.sourceType, href: socialItemAdminHref(search.sourceType, search.sourceId) } : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Posted to"
        description="Everything the website posted, or tried to post, to our Facebook Page, Instagram, Telegram channel and Google. Waiting posts are sent every few minutes within each account's 24-hour limit; a failed post is tried again a few times before it shows as Failed."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Post everywhere" }]}
        actions={canAccounts ? { label: "Social accounts", href: SOCIAL_PATHS.accounts, variant: "outline" } : undefined}
      />

      {counts.failed > 0 && search.status !== "failed" ? (
        <Callout tone="warning" title={`${counts.failed} ${counts.failed === 1 ? "post" : "posts"} failed`} action={{ label: "Show failed posts", href: `${SOCIAL_PATHS.log}?status=failed` }}>
          Read the reason, fix the account if needed, then press Retry. Cancel a post you do not want to send.
        </Callout>
      ) : null}

      {oneItem ? (
        <Callout tone="info" title={`Showing the posts of one ${SOCIAL_SOURCE_LABELS[oneItem.type].toLowerCase()}`} action={{ label: "Show all posts", href: SOCIAL_PATHS.log }}>
          {oneItem.href ? (
            <Link href={oneItem.href} className="font-medium underline underline-offset-4">
              Open the item
            </Link>
          ) : null}
        </Callout>
      ) : null}

      <FilterScope>
        <div className="space-y-4">
          <FilterBar label="Filter posts" paramKeys={["channel", "status"]}>
            <FilterSelect param="channel" label="Channel" allLabel="All channels" options={channelOptions} />
            <FilterSelect param="status" label="Status" allLabel="All statuses" options={STATUS_OPTIONS} />
          </FilterBar>
          <FilterChips
            filters={[
              { param: "channel", label: "Channel", options: channelOptions },
              { param: "status", label: "Status", options: STATUS_OPTIONS },
            ]}
          />
          <FilterPendingRegion>
            {result.items.length ? (
              <SocialPostsTable
                rows={result.items}
                canPublish={canPublish}
                timeZone={timeZone}
                footer={
                  <Pagination pathname={SOCIAL_PATHS.log} searchParams={raw} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="posts" />
                }
              />
            ) : (
              <EmptyState
                icon={<Share2 />}
                title={filtered || oneItem ? "No posts match" : "Nothing posted yet"}
                description={
                  filtered || oneItem
                    ? "Try another channel or status, or clear the filters."
                    : "When an item is published with Also post to ticked, its posts appear here. Connect the accounts first on Social accounts."
                }
                primaryAction={!filtered && !oneItem && canAccounts ? { label: "Open Social accounts", href: SOCIAL_PATHS.accounts } : undefined}
              />
            )}
          </FilterPendingRegion>
        </div>
      </FilterScope>
    </div>
  );
}
