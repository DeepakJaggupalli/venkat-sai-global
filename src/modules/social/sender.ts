import "server-only";

import { and, asc, count, eq, gt, inArray, lte, min } from "drizzle-orm";

import { db } from "@/db";
import { socialPosts, type SocialPostRow } from "@/db/schema/social-posts";
import { logger } from "@/lib/logger";
import { notifyStaff } from "@/modules/notifications";
import { getSettings, isFeatureEnabled } from "@/modules/settings";

import { setSocialAccountStatus } from "./accounts";
import { SOCIAL_ADAPTERS } from "./adapters";
import { renderSocialCaption } from "./captions";
import { accountConnected, loadSocialCredentials } from "./credentials";
import { socialChannelOn } from "./queue";
import {
  accountOf,
  channelsOfAccount,
  SOCIAL_ACCOUNT_LABELS,
  SOCIAL_CHANNEL_LABELS,
  SOCIAL_SEND_BATCH,
  SOCIAL_STUCK_SENDING_MINUTES,
  socialLogHref,
  trackedSocialUrl,
  type SocialAccount,
} from "./rules";
import { loadSocialSourceDetails } from "./sources";
import { testPostCaption, testPostPictureFileId } from "./test-post";
import type { SocialCredentials, SocialSendJob, SocialSendResult } from "./types";

/**
 * The sender of Post everywhere (social.send_queued every 5 minutes, and right after a post is queued or retried).
 * Rows are claimed one at a time with `for update skip locked`, so runs never send the same row twice. Each account
 * keeps a rolling 24-hour limit counted from posted rows (Instagram feed posts and stories together). A row that fails
 * with a retryable error waits in the queue for the next try; after the last try it is Failed and staff are told once.
 */

export type SocialSendSummary = { posted: number; failed: number; skipped: number; waiting: number };

type SenderSettings = {
  limits: Record<SocialAccount, number>;
  maxAttempts: number;
  retryMinutes: number;
  noFeeLine: string;
};

type Outcome = "posted" | "failed" | "skipped" | "waiting";

/** Stop claiming new rows after this long, so one run stays inside the task timeout. */
const RUN_BUDGET_MS = 50_000;

async function loadSenderSettings(): Promise<SenderSettings> {
  const s = await getSettings([
    "social.facebook_daily_limit",
    "social.instagram_daily_limit",
    "social.telegram_daily_limit",
    "social.google_daily_limit",
    "social.google_business_daily_limit",
    "social.linkedin_daily_limit",
    "social.max_attempts",
    "social.retry_minutes",
    "social.no_fee_line",
  ]);
  return {
    limits: {
      facebook: s["social.facebook_daily_limit"],
      instagram: s["social.instagram_daily_limit"],
      telegram: s["social.telegram_daily_limit"],
      google: s["social.google_daily_limit"],
      google_business: s["social.google_business_daily_limit"],
      linkedin: s["social.linkedin_daily_limit"],
    },
    maxAttempts: Math.max(1, s["social.max_attempts"]),
    retryMinutes: Math.max(1, s["social.retry_minutes"]),
    noFeeLine: s["social.no_fee_line"],
  };
}

/**
 * A crash while sending leaves a row in "sending". It may already be live, so it is not sent again on its own: it is
 * marked Failed and staff check the channel before pressing Retry.
 */
async function releaseStuckRows(now: Date): Promise<void> {
  await db
    .update(socialPosts)
    .set({ status: "failed", error: "Sending was interrupted. Check the channel, then press Retry if the post is missing." })
    .where(and(eq(socialPosts.status, "sending"), lte(socialPosts.updatedAt, new Date(now.getTime() - SOCIAL_STUCK_SENDING_MINUTES * 60_000))));
}

/** Claim the next due row, or move it to the next free slot when its account reached the rolling 24-hour limit. */
async function claimNext(now: Date, settings: SenderSettings, onlyIds: string[] | undefined): Promise<{ row: SocialPostRow | null; deferred: boolean }> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(socialPosts)
      .where(and(eq(socialPosts.status, "queued"), lte(socialPosts.nextAttemptAt, now), onlyIds?.length ? inArray(socialPosts.id, onlyIds) : undefined))
      .orderBy(asc(socialPosts.nextAttemptAt), asc(socialPosts.createdAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!row) return { row: null, deferred: false };

    const account = accountOf(row.channel);
    const channels = channelsOfAccount(account);
    const windowStart = new Date(now.getTime() - 24 * 3600_000);
    const [[posted], [sending]] = await Promise.all([
      tx
        .select({ value: count(), oldest: min(socialPosts.postedAt) })
        .from(socialPosts)
        .where(and(inArray(socialPosts.channel, channels), eq(socialPosts.status, "posted"), gt(socialPosts.postedAt, windowStart))),
      tx
        .select({ value: count() })
        .from(socialPosts)
        .where(and(inArray(socialPosts.channel, channels), eq(socialPosts.status, "sending"))),
    ]);
    const used = (posted?.value ?? 0) + (sending?.value ?? 0);
    if (used >= settings.limits[account]) {
      // Next free slot: when the oldest post in the window turns 24 hours old (or a few minutes when only sends are running).
      const oldest = posted?.oldest ? new Date(posted.oldest) : null;
      const nextAttemptAt = oldest ? new Date(oldest.getTime() + 24 * 3600_000 + 60_000) : new Date(now.getTime() + 5 * 60_000);
      await tx
        .update(socialPosts)
        .set({ nextAttemptAt, error: `Waiting: the ${SOCIAL_ACCOUNT_LABELS[account]} limit of ${settings.limits[account]} posts in 24 hours is reached` })
        .where(eq(socialPosts.id, row.id));
      return { row: null, deferred: true };
    }
    const [claimed] = await tx
      .update(socialPosts)
      .set({ status: "sending", attempts: row.attempts + 1, error: null })
      .where(eq(socialPosts.id, row.id))
      .returning();
    return { row: claimed ?? null, deferred: false };
  });
}

async function finishSkipped(row: SocialPostRow, reason: string): Promise<Outcome> {
  await db.update(socialPosts).set({ status: "skipped", error: reason }).where(and(eq(socialPosts.id, row.id), eq(socialPosts.status, "sending")));
  return "skipped";
}

/** The job for one claimed row: link, caption and picture (x4 loads the item, x2 writes the caption). */
async function buildJob(row: SocialPostRow, settings: SenderSettings): Promise<{ job: SocialSendJob } | { skip: string } | { fail: SocialSendResult & { ok: false } }> {
  const base = { postId: row.id, channel: row.channel, action: row.action, title: row.title, preparedImageFileId: row.imageFileId };
  if (row.channel === "google") {
    // Google gets the canonical page as queued (a removed page cannot be loaded any more).
    if (!row.url) return { fail: { ok: false, error: "No page address to send to Google", retryable: false } };
    return { job: { ...base, url: row.url, caption: null, sourceImageFileId: null } };
  }

  if (row.sourceType === "test" || !row.sourceId) {
    const url = trackedSocialUrl(row.url ?? "", row.channel, "test");
    return { job: { ...base, url, caption: testPostCaption(settings.noFeeLine, url), sourceImageFileId: await testPostPictureFileId() } };
  }

  let details: Awaited<ReturnType<typeof loadSocialSourceDetails>>;
  try {
    details = await loadSocialSourceDetails({ type: row.sourceType, id: row.sourceId });
  } catch (error) {
    logger.warn("Social post: the item could not be loaded", { postId: row.id, sourceType: row.sourceType, error });
    return { fail: { ok: false, error: "Could not read the item from the website", retryable: true } };
  }
  if (!details) return { skip: "No longer on the website" };
  const url = trackedSocialUrl(details.url, row.channel, row.sourceType);
  let caption: string;
  try {
    caption = await renderSocialCaption(details, row.channel, url);
  } catch (error) {
    logger.warn("Social post: the caption could not be written", { postId: row.id, error });
    return { fail: { ok: false, error: "Could not write the caption", retryable: true } };
  }
  return { job: { ...base, url, caption, sourceImageFileId: details.imageFileId } };
}

async function sendClaimed(row: SocialPostRow, credentials: SocialCredentials, settings: SenderSettings): Promise<Outcome> {
  const account = accountOf(row.channel);
  if (!(await socialChannelOn(row.channel))) return finishSkipped(row, "Switched off in Modules");
  if (!accountConnected(credentials, account)) return finishSkipped(row, `${SOCIAL_ACCOUNT_LABELS[account]} is not connected`);

  const built = await buildJob(row, settings);
  if ("skip" in built) return finishSkipped(row, built.skip);
  let job: SocialSendJob | null = null;
  let result: SocialSendResult;
  if ("fail" in built) {
    result = built.fail;
  } else {
    job = built.job;
    if ((row.channel === "instagram" || row.channel === "instagram_story") && !job.sourceImageFileId && !job.preparedImageFileId) {
      return finishSkipped(row, "No picture: Instagram posts need one");
    }
    try {
      result = await SOCIAL_ADAPTERS[row.channel].send(job, credentials);
    } catch (error) {
      logger.warn("Social adapter threw while sending", { postId: row.id, channel: row.channel, errorName: error instanceof Error ? error.name : "unknown" });
      result = { ok: false, error: "Sending stopped unexpectedly", retryable: true };
    }
  }
  if (result.ok) {
    await db
      .update(socialPosts)
      .set({
        status: "posted",
        postedAt: new Date(),
        externalId: result.externalId,
        externalUrl: result.externalUrl,
        url: job?.url ?? row.url,
        caption: job?.caption ?? null,
        imageFileId: result.preparedImageFileId ?? row.imageFileId,
        error: null,
      })
      .where(eq(socialPosts.id, row.id));
    return "posted";
  }

  const error = result.error.slice(0, 1000) || "The channel did not accept the post";
  const imageFileId = result.preparedImageFileId ?? row.imageFileId;
  if (result.accountProblem) {
    await setSocialAccountStatus(account, { state: "error", checkedAt: new Date().toISOString(), error }).catch((e: unknown) =>
      logger.warn("Could not store the social account status", { account, error: e }),
    );
  }
  if (result.retryable && row.attempts < settings.maxAttempts) {
    const waitSeconds = Math.max(settings.retryMinutes * 60, result.retryAfterSeconds ?? 0);
    await db
      .update(socialPosts)
      .set({ status: "queued", nextAttemptAt: new Date(Date.now() + waitSeconds * 1000), error: `Try ${row.attempts} of ${settings.maxAttempts} failed: ${error}`.slice(0, 1000), imageFileId })
      .where(eq(socialPosts.id, row.id));
    return "waiting";
  }
  await db.update(socialPosts).set({ status: "failed", error, imageFileId }).where(eq(socialPosts.id, row.id));
  if (row.sourceType !== "test") {
    try {
      await notifyStaff({
        event: "social.post_failed",
        permission: "content.publish",
        data: { title: row.title, channel: SOCIAL_CHANNEL_LABELS[row.channel], reason: error },
        link: socialLogHref({ status: "failed" }),
      });
    } catch (e) {
      logger.warn("Could not queue the social post failure alert", { postId: row.id, error: e });
    }
  }
  return "failed";
}

/**
 * Send due rows (all, or only `onlyIds` right after a Test post or Retry). Does nothing while social.posting is off:
 * the queue waits until it is switched on again.
 */
export async function sendDueSocialPosts(opts: { onlyIds?: string[]; now?: Date; max?: number } = {}): Promise<SocialSendSummary> {
  const summary: SocialSendSummary = { posted: 0, failed: 0, skipped: 0, waiting: 0 };
  if (!(await isFeatureEnabled("social.posting"))) return summary;
  const started = Date.now();
  const now = opts.now ?? new Date();
  await releaseStuckRows(now);
  const [settings, credentials] = await Promise.all([loadSenderSettings(), loadSocialCredentials()]);
  const max = opts.max ?? SOCIAL_SEND_BATCH;
  for (let i = 0; i < max && Date.now() - started < RUN_BUDGET_MS; i++) {
    const { row, deferred } = await claimNext(now, settings, opts.onlyIds);
    if (deferred) {
      summary.waiting++;
      continue;
    }
    if (!row) break;
    const outcome = await sendClaimed(row, credentials, settings);
    summary[outcome]++;
  }
  return summary;
}
