import "server-only";

import { and, eq } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { socialPosts } from "@/db/schema";
import { logger } from "@/lib/logger";
import { isFeatureEnabled } from "@/modules/settings";

import { resolveSocialChannels, SOCIAL_CONTENT_TYPE_SWITCH } from "./choices";
import { queueSocialPost } from "./queue";
import { loadSocialSourceDetails, socialTypeForCollection } from "./sources";
import type { SocialContentType, SocialSource } from "./types";

/**
 * Publish hooks (x4): the content, announcement, worker-story and training services call these when an item goes
 * live or comes down. They queue rows of the Posted to log through x1's queueSocialPost and never block or roll back
 * the publication: every read runs in a savepoint of the caller's transaction and every failure is only logged.
 * This file imports no content, training, worker-stories or jobs module (those import it).
 */

export { socialTypeForCollection };

export type SocialPublishOptions = {
  /** Staff member who published or approved (null for scheduled publishing and system tasks). */
  actorUserId?: string | null;
  /**
   * First time the item goes live (default true). Social channels are posted on the first publication only, so a
   * later update, rollback or unarchive never posts again; Google gets a fresh notice on every publication.
   */
  firstPublication?: boolean;
};

/** Run `fn` in a savepoint of `tx` (so a failed read cannot abort the caller's transaction), or on the pool. */
function inSavepoint(tx: DbOrTx | undefined, fn: (t: DbOrTx) => Promise<void>): Promise<void> {
  return tx ? tx.transaction(fn) : fn(db);
}

function isContentType(type: SocialSource["type"]): type is SocialContentType {
  return type !== "job";
}

/**
 * An item went live (published, approved, scheduled start, story first shown, batch opened). Queues one post per
 * chosen channel (instagram also queues its story) and, for requirement posters with Google chosen, a Google
 * url_updated notice. Nothing while social.posting or the type's switch is off, or when the item is not public.
 */
export async function onSocialSourcePublished(source: SocialSource, tx?: DbOrTx, opts: SocialPublishOptions = {}): Promise<void> {
  const type = source.type;
  if (!isContentType(type)) return;
  try {
    if (!(await isFeatureEnabled("social.posting")) || !(await isFeatureEnabled(SOCIAL_CONTENT_TYPE_SWITCH[type]))) return;
    const ticksOn = await isFeatureEnabled("social.publish_ticks");
    const first = opts.firstPublication ?? true;
    await inSavepoint(tx, async (t) => {
      const channels = await resolveSocialChannels({ type, id: source.id }, ticksOn, t);
      const queueGoogle = type === "requirement_post" && channels.includes("google");
      const social = first ? channels.filter((channel) => channel !== "google") : [];
      if (!social.length && !queueGoogle) return;
      const details = await loadSocialSourceDetails(source, t);
      if (!details) return;
      const base = { source, title: details.label.slice(0, 300), url: details.url, createdByUserId: opts.actorUserId ?? null };
      for (const channel of social) {
        await queueSocialPost({ ...base, channel }, t);
        if (channel === "instagram") await queueSocialPost({ ...base, channel: "instagram_story" }, t);
      }
      if (queueGoogle) await queueSocialPost({ ...base, channel: "google", action: "url_updated" }, t);
    });
  } catch (error) {
    logger.warn("Could not queue the posts of a published item", { sourceType: source.type, sourceId: source.id, error });
  }
}

/**
 * An item comes down (unpublished or archived; called while it is still live). Requirement posters only: Google is
 * told the page is gone when a url_updated notice was posted for it. Social posts stay as they are.
 */
export async function onSocialSourceOffline(source: SocialSource, tx?: DbOrTx, opts: Pick<SocialPublishOptions, "actorUserId"> = {}): Promise<void> {
  if (source.type !== "requirement_post") return;
  try {
    if (!(await isFeatureEnabled("social.posting")) || !(await isFeatureEnabled(SOCIAL_CONTENT_TYPE_SWITCH.requirement_post))) return;
    await inSavepoint(tx, async (t) => {
      const [notified] = await t
        .select({ url: socialPosts.url })
        .from(socialPosts)
        .where(and(eq(socialPosts.channel, "google"), eq(socialPosts.action, "url_updated"), eq(socialPosts.status, "posted"), eq(socialPosts.sourceType, source.type), eq(socialPosts.sourceId, source.id)))
        .limit(1);
      if (!notified?.url) return;
      const details = await loadSocialSourceDetails(source, t);
      await queueSocialPost(
        { channel: "google", action: "url_deleted", source, title: (details?.label ?? "Requirement poster removed").slice(0, 300), url: details?.url ?? notified.url, createdByUserId: opts.actorUserId ?? null },
        t,
      );
    });
  } catch (error) {
    logger.warn("Could not queue the Google removal notice", { sourceType: source.type, sourceId: source.id, error });
  }
}
