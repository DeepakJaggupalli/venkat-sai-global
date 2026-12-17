import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { after } from "next/server";

import { db, type DbOrTx } from "@/db";
import { socialPosts, type SocialChannel, type SocialPostAction } from "@/db/schema/social-posts";
import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { isFeatureEnabled } from "@/modules/settings";

import { accountConnected, loadSocialCredentials } from "./credentials";
import { accountOf, SOCIAL_ACCOUNT_LABELS, SOCIAL_CHANNEL_SWITCH } from "./rules";
import type { SocialSource } from "./types";

export type QueueSocialPostInput = {
  channel: SocialChannel;
  /** Default "post"; url_updated / url_deleted for channel google only. */
  action?: SocialPostAction;
  source: SocialSource;
  /** Log title, e.g. "Requirement poster: Welders for Qatar" (never a person's name). */
  title: string;
  /** Canonical absolute URL (x1 adds tracking tags for social channels when sending; Google gets it as is). */
  url: string | null;
  createdByUserId?: string | null;
};

/** True when posting and the channel's own switch are both on (parents applied by isFeatureEnabled). */
export async function socialChannelOn(channel: SocialChannel): Promise<boolean> {
  return (await isFeatureEnabled("social.posting")) && (await isFeatureEnabled(SOCIAL_CHANNEL_SWITCH[channel]));
}

/** Send due rows right after the response (inside a request); elsewhere the social.send_queued task picks them up. */
export function kickSocialSender(onlyIds?: string[]): void {
  try {
    after(async () => {
      try {
        const { sendDueSocialPosts } = await import("./sender");
        await sendDueSocialPosts({ onlyIds });
      } catch (error) {
        logger.warn("Immediate social post run failed; the social.send_queued task will retry", { error });
      }
    });
  } catch {
    // Not in a request scope (scheduled publishing, scripts): the recurring task sends it.
  }
}

/**
 * Queue one row of the Posted to log. Idempotent (one post per item per channel; Google notices de-duplicated while
 * one is still queued). Runs in a savepoint of `tx` and never throws for business reasons: a channel switched off
 * returns null; a channel not connected is logged as skipped.
 */
export async function queueSocialPost(input: QueueSocialPostInput, tx?: DbOrTx): Promise<{ id: string } | null> {
  const action: SocialPostAction = input.action ?? "post";
  const { channel, source } = input;
  let queued: { id: string; status: string } | null = null;
  try {
    if ((channel === "google") === (action === "post") || (source.type === "job" && channel !== "google")) {
      logger.warn("Social post not queued: channel and action do not match", { channel, action, sourceType: source.type });
      return null;
    }
    if (!(await socialChannelOn(channel))) return null;
    const connected = accountConnected(await loadSocialCredentials(), accountOf(channel));
    const title = input.title.trim().slice(0, 300) || "Untitled item";
    const executor = tx ?? db;
    queued = await executor.transaction(async (sp) => {
      if (channel === "google") {
        // A Google notice for the same page and action that is still waiting covers this one.
        const [waiting] = await sp
          .select({ id: socialPosts.id, status: socialPosts.status })
          .from(socialPosts)
          .where(
            and(
              eq(socialPosts.channel, "google"),
              eq(socialPosts.action, action),
              eq(socialPosts.sourceType, source.type),
              eq(socialPosts.sourceId, source.id),
              input.url ? eq(socialPosts.url, input.url) : isNull(socialPosts.url),
              inArray(socialPosts.status, ["queued", "sending"]),
            ),
          )
          .limit(1);
        if (waiting) return waiting;
      }
      const [row] = await sp
        .insert(socialPosts)
        .values({
          channel,
          action,
          sourceType: source.type,
          sourceId: source.id,
          title,
          url: input.url,
          status: connected ? "queued" : "skipped",
          error: connected ? null : `${SOCIAL_ACCOUNT_LABELS[accountOf(channel)]} is not connected`,
          createdByUserId: input.createdByUserId ?? null,
        })
        // One post per item per channel (partial unique index): publishing again never posts twice.
        .onConflictDoNothing()
        .returning({ id: socialPosts.id, status: socialPosts.status });
      return row ?? null;
    });
  } catch (error) {
    logger.warn("Could not queue the social post", { channel, sourceType: source.type, sourceId: source.id, error });
    return null;
  }
  if (!queued) return null;
  if (queued.status === "queued") kickSocialSender();
  return { id: queued.id };
}

function assertCanPublish(ctx: StaffContext): void {
  if (!staffCan(ctx, "content.publish")) throw new ActionError("You do not have permission to retry or cancel posts.");
}

/** Failed, skipped or cancelled → waiting again with a fresh count of tries. */
export async function retrySocialPost(ctx: StaffContext, id: string): Promise<void> {
  assertCanPublish(ctx);
  const [row] = await db.select({ channel: socialPosts.channel }).from(socialPosts).where(eq(socialPosts.id, id)).limit(1);
  if (!row) throw new ActionError("This post is no longer in the log.");
  if (!(await socialChannelOn(row.channel))) throw new ActionError("This channel is switched off in Modules. Switch it on first.");
  const [updated] = await db
    .update(socialPosts)
    .set({ status: "queued", attempts: 0, nextAttemptAt: new Date(), error: null })
    .where(and(eq(socialPosts.id, id), inArray(socialPosts.status, ["failed", "skipped", "cancelled"])))
    .returning({ id: socialPosts.id });
  if (!updated) throw new ActionError("Only failed, skipped or cancelled posts can be tried again.");
  await audit({ action: "social.post_retried", entityType: "social_post", entityId: id, metadata: { channel: row.channel } });
  kickSocialSender([id]);
}

/** Waiting or failed → cancelled (it is not sent). */
export async function cancelSocialPost(ctx: StaffContext, id: string): Promise<void> {
  assertCanPublish(ctx);
  const [updated] = await db
    .update(socialPosts)
    .set({ status: "cancelled" })
    .where(and(eq(socialPosts.id, id), inArray(socialPosts.status, ["queued", "failed"])))
    .returning({ id: socialPosts.id, channel: socialPosts.channel });
  if (!updated) throw new ActionError("Only waiting or failed posts can be cancelled.");
  await audit({ action: "social.post_cancelled", entityType: "social_post", entityId: id, metadata: { channel: updated.channel } });
}
