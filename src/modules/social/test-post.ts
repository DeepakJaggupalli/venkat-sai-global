import "server-only";

import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { cmsEntries, files, mediaAssets } from "@/db/schema";
import { socialPosts } from "@/db/schema/social-posts";
import { ActionError } from "@/lib/actions";
import { absoluteUrl } from "@/lib/env";
import { staffCan, type StaffContext } from "@/modules/identity/authz";

import { accountConnected, loadSocialCredentials } from "./credentials";
import { kickSocialSender, socialChannelOn } from "./queue";
import { accountOf, SOCIAL_ACCOUNT_LABELS, SOCIAL_CHANNEL_LABELS, SOCIAL_TEST_POST_TITLE, type SocialTestPostChannel } from "./rules";

/**
 * Test post button on Social accounts: queues a `test` row for one channel and sends it right after the response. It
 * links to the site home and uses the newest published requirement poster picture when there is one (Instagram needs
 * a picture). No candidate data and no item: the caption is built here, not from a caption template.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The picture of the newest published requirement poster (a public media item), or null. */
export async function testPostPictureFileId(): Promise<string | null> {
  const posters = await db
    .select({ assetId: sql<string | null>`${cmsEntries.data}->>'posterAssetId'` })
    .from(cmsEntries)
    .where(and(eq(cmsEntries.collection, "requirement_posts"), eq(cmsEntries.status, "published")))
    .orderBy(desc(cmsEntries.publishedAt))
    .limit(5);
  const assetIds = posters.map((p) => p.assetId).filter((id): id is string => typeof id === "string" && UUID_RE.test(id));
  if (!assetIds.length) return null;
  const assets = await db
    .select({ assetId: mediaAssets.id, fileId: files.id })
    .from(mediaAssets)
    .innerJoin(files, eq(files.id, mediaAssets.fileId))
    .where(and(inArray(mediaAssets.id, assetIds), eq(mediaAssets.visibility, "public"), isNull(mediaAssets.deletedAt), isNull(files.deletedAt)));
  const byAsset = new Map(assets.map((a) => [a.assetId, a.fileId]));
  return assetIds.map((id) => byAsset.get(id)).find((fileId): fileId is string => Boolean(fileId)) ?? null;
}

/** Caption of a test post: what it is, the no-fee line and the link. */
export function testPostCaption(noFeeLine: string, url: string): string {
  return [`${SOCIAL_TEST_POST_TITLE}.`, "We are checking that our website can post here automatically.", noFeeLine.trim(), url].filter(Boolean).join("\n\n");
}

export async function queueTestPost(ctx: StaffContext, channel: SocialTestPostChannel): Promise<{ id: string }> {
  if (!staffCan(ctx, "settings.integrations")) throw new ActionError("You do not have permission to send test posts.");
  if (!(await socialChannelOn(channel))) throw new ActionError(`${SOCIAL_CHANNEL_LABELS[channel]} is switched off in Modules.`);
  const account = accountOf(channel);
  if (!accountConnected(await loadSocialCredentials(), account)) throw new ActionError(`${SOCIAL_ACCOUNT_LABELS[account]} is not connected.`);
  if (channel === "instagram" && !(await testPostPictureFileId())) {
    throw new ActionError("Instagram needs a picture. Publish a requirement poster first, then send the test post.");
  }
  const [row] = await db
    .insert(socialPosts)
    .values({ channel, action: "post", sourceType: "test", sourceId: null, title: SOCIAL_TEST_POST_TITLE, url: absoluteUrl("/"), status: "queued", createdByUserId: ctx.user.id })
    .returning({ id: socialPosts.id });
  kickSocialSender([row!.id]);
  return { id: row!.id };
}
