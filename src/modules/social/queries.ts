import "server-only";

import { and, count, desc, eq, gt, inArray, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { socialPosts, type SocialChannel, type SocialPostAction, type SocialPostStatus, type SocialSourceType } from "@/db/schema/social-posts";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";

import { channelsOfAccount, SOCIAL_ACCOUNTS, SOCIAL_TEST_POST_CHANNELS, type SocialAccount } from "./rules";
import type { SocialLogSearch } from "./schemas";

/** Reads of the Posted to log. Callers authorise (content.view or settings.view) before calling. */

export type SocialLogItem = {
  id: string;
  channel: SocialChannel;
  action: SocialPostAction;
  sourceType: SocialSourceType;
  sourceId: string | null;
  title: string;
  status: SocialPostStatus;
  attempts: number;
  externalUrl: string | null;
  error: string | null;
  postedAt: Date | null;
  nextAttemptAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

function whereFor(search: SocialLogSearch): SQL | undefined {
  return and(
    search.channel ? eq(socialPosts.channel, search.channel) : undefined,
    search.status ? eq(socialPosts.status, search.status) : undefined,
    search.sourceType ? eq(socialPosts.sourceType, search.sourceType) : undefined,
    search.sourceId ? eq(socialPosts.sourceId, search.sourceId) : undefined,
  );
}

/** Newest first. No captions or tokens: the log shows the title, channel, status, link and reason. */
export async function listSocialPosts(search: SocialLogSearch, page: PageQuery): Promise<Paginated<SocialLogItem>> {
  const where = whereFor(search);
  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: socialPosts.id,
        channel: socialPosts.channel,
        action: socialPosts.action,
        sourceType: socialPosts.sourceType,
        sourceId: socialPosts.sourceId,
        title: socialPosts.title,
        status: socialPosts.status,
        attempts: socialPosts.attempts,
        externalUrl: socialPosts.externalUrl,
        error: socialPosts.error,
        postedAt: socialPosts.postedAt,
        nextAttemptAt: socialPosts.nextAttemptAt,
        createdAt: socialPosts.createdAt,
        updatedAt: socialPosts.updatedAt,
      })
      .from(socialPosts)
      .where(where)
      .orderBy(desc(socialPosts.createdAt), desc(socialPosts.id))
      .limit(page.pageSize)
      .offset(page.offset),
    db.select({ value: count() }).from(socialPosts).where(where),
  ]);
  return paginated(rows, total?.value ?? 0, page);
}

/** Rows per status (for the summary above the log). */
export async function countSocialPostsByStatus(): Promise<Record<SocialPostStatus, number>> {
  const rows = await db.select({ status: socialPosts.status, value: count() }).from(socialPosts).groupBy(socialPosts.status);
  const out: Record<SocialPostStatus, number> = { queued: 0, sending: 0, posted: 0, failed: 0, skipped: 0, cancelled: 0 };
  for (const r of rows) out[r.status] = r.value;
  return out;
}

/** Posts made per account in the last 24 hours (Instagram feed posts and stories together), as the sender counts them. */
export async function socialUsageLast24h(now = new Date()): Promise<Record<SocialAccount, number>> {
  const rows = await db
    .select({ channel: socialPosts.channel, value: count() })
    .from(socialPosts)
    .where(and(eq(socialPosts.status, "posted"), gt(socialPosts.postedAt, new Date(now.getTime() - 24 * 3600_000))))
    .groupBy(socialPosts.channel);
  const byChannel = new Map(rows.map((r) => [r.channel, r.value]));
  return Object.fromEntries(
    SOCIAL_ACCOUNTS.map((account) => [account, channelsOfAccount(account).reduce((sum, channel) => sum + (byChannel.get(channel) ?? 0), 0)]),
  ) as Record<SocialAccount, number>;
}

/** The newest test post of each channel (shown on the account cards). */
export async function latestTestPosts(): Promise<Map<SocialChannel, Pick<SocialLogItem, "id" | "status" | "error" | "externalUrl" | "createdAt">>> {
  const rows = await db
    .selectDistinctOn([socialPosts.channel], {
      id: socialPosts.id,
      channel: socialPosts.channel,
      status: socialPosts.status,
      error: socialPosts.error,
      externalUrl: socialPosts.externalUrl,
      createdAt: socialPosts.createdAt,
    })
    .from(socialPosts)
    .where(and(eq(socialPosts.sourceType, "test"), inArray(socialPosts.channel, [...SOCIAL_TEST_POST_CHANNELS])))
    .orderBy(socialPosts.channel, desc(socialPosts.createdAt));
  return new Map(rows.map(({ channel, ...rest }) => [channel, rest]));
}
