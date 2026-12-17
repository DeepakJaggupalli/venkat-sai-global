import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { announcements, batches, cmsEntries, socialPosts, workerStories } from "@/db/schema";
import type { SocialChannel, SocialPostAction, SocialPostStatus } from "@/db/schema/social-posts";
import { CONTENT_ADMIN_PATHS } from "@/modules/content/links";
import { STORIES_ADMIN_PATH } from "@/modules/worker-stories/rules";

import { SOCIAL_CMS_COLLECTIONS } from "./sources";
import type { SocialContentType, SocialSource } from "./types";

/**
 * The Posted to status of one item (x4): whether it can still get ticks, and one line per channel from the Posted to
 * log (social_posts). Staff pages only; never candidate data.
 */

export type SocialItemState = {
  /** Already live on the website at least once (ticks apply only before that). */
  everPublished: boolean;
  /** Can be posted at all (a partner request or portal-only notice, or a withdrawn story, cannot). */
  eligible: boolean;
  /** Staff may save ticks for it (eligible, and for batches our own batch still running). */
  choosable: boolean;
};

const PUBLIC_AUDIENCE = sql`array['public', 'all']::text[]`;

/** The item's own state; null when it does not exist (or is deleted). */
export async function findSocialItem(source: SocialSource & { type: SocialContentType }): Promise<SocialItemState | null> {
  switch (source.type) {
    case "requirement_post":
    case "news":
    case "blog_post":
    case "event": {
      const [row] = await db
        .select({ publishedAt: cmsEntries.publishedAt, deletedAt: cmsEntries.deletedAt })
        .from(cmsEntries)
        .where(and(eq(cmsEntries.id, source.id), eq(cmsEntries.collection, SOCIAL_CMS_COLLECTIONS[source.type])))
        .limit(1);
      if (!row || row.deletedAt) return null;
      return { everPublished: row.publishedAt !== null, eligible: true, choosable: true };
    }
    case "notice": {
      const [row] = await db
        .select({ publishedAt: announcements.publishedAt, isPublic: sql<boolean>`${announcements.organizationId} is null and ${announcements.audience} && ${PUBLIC_AUDIENCE}` })
        .from(announcements)
        .where(eq(announcements.id, source.id))
        .limit(1);
      if (!row) return null;
      return { everPublished: row.publishedAt !== null, eligible: row.isPublic, choosable: row.isPublic };
    }
    case "worker_story": {
      const [row] = await db
        .select({ publishedAt: workerStories.publishedAt, consentToPublish: workerStories.consentToPublish, withdrawnAt: workerStories.withdrawnAt })
        .from(workerStories)
        .where(eq(workerStories.id, source.id))
        .limit(1);
      if (!row) return null;
      const eligible = row.consentToPublish && row.withdrawnAt === null;
      return { everPublished: row.publishedAt !== null, eligible, choosable: eligible };
    }
    case "training_batch": {
      const [row] = await db.select({ status: batches.status, organizationId: batches.organizationId }).from(batches).where(eq(batches.id, source.id)).limit(1);
      if (!row) return null;
      return { everPublished: row.status !== "planned", eligible: true, choosable: row.organizationId === null && row.status !== "cancelled" };
    }
  }
}

export type SocialItemPostLine = {
  id: string;
  channel: SocialChannel;
  action: SocialPostAction;
  status: SocialPostStatus;
  externalUrl: string | null;
  /** Plain-English reason of a failure or skip (never a token). */
  error: string | null;
  postedAt: Date | null;
  updatedAt: Date;
};

/** One line per channel: the newest row of each (Google keeps one line for its latest notice). */
export async function loadSocialItemPosts(source: SocialSource): Promise<SocialItemPostLine[]> {
  const rows = await db
    .select({
      id: socialPosts.id,
      channel: socialPosts.channel,
      action: socialPosts.action,
      status: socialPosts.status,
      externalUrl: socialPosts.externalUrl,
      error: socialPosts.error,
      postedAt: socialPosts.postedAt,
      updatedAt: socialPosts.updatedAt,
    })
    .from(socialPosts)
    .where(and(eq(socialPosts.sourceType, source.type), eq(socialPosts.sourceId, source.id)))
    .orderBy(desc(socialPosts.createdAt))
    .limit(50);
  const seen = new Set<SocialChannel>();
  return rows.filter((row) => (seen.has(row.channel) ? false : (seen.add(row.channel), true)));
}

/** The item's Command Centre page (revalidated after its ticks are saved). */
export function socialItemAdminPath(source: SocialSource & { type: SocialContentType }): string {
  switch (source.type) {
    case "requirement_post":
    case "news":
    case "blog_post":
    case "event":
      return CONTENT_ADMIN_PATHS.entry(SOCIAL_CMS_COLLECTIONS[source.type], source.id);
    case "notice":
      return CONTENT_ADMIN_PATHS.announcement(source.id);
    case "worker_story":
      return `${STORIES_ADMIN_PATH}/${source.id}`;
    case "training_batch":
      return `/admin/training/batches/${source.id}`;
  }
}

/** The Posted to log filtered to this item (x1's /admin/social filters). */
export function postedToLogHref(source: SocialSource): string {
  return `/admin/social?${new URLSearchParams({ sourceType: source.type, sourceId: source.id }).toString()}`;
}
