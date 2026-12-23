/**
 * Post everywhere: the posting queue and the "Posted to" log (social.posting). Layer 49 — after core (users, files);
 * imports nothing from a later layer.
 *
 * One row per item per channel: a Facebook Page photo post, an Instagram feed post or story, a Telegram channel post,
 * or a Google Indexing API notice (URL_UPDATED / URL_DELETED) for a job page. Rows are queued when an item is published
 * (or approved), by the Test post button, or by staff; the social.send_queued task sends them within the per-channel
 * limits (Instagram: 50 API posts in a rolling 24 hours) and retries failures. Never candidate data: the source is a
 * requirement poster, news or blog post, event, public notice, training batch, job or an approved worker story (trade,
 * country and link only). Account tokens are never stored here (encrypted admin settings, src/modules/social).
 * Never seeded. The daily social.cleanup task deletes rows older than social.keep_days.
 */
import { sql } from "drizzle-orm";
import { check, index, pgTable, smallint, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps, tstz } from "./_shared";
import { files, users } from "./core";

/**
 * Where a row goes. instagram_story is queued with an instagram feed post while social.instagram_story is on.
 * google_business (Google Business Profile update) and linkedin (LinkedIn Page post) are optional, ticked per item.
 */
export const SOCIAL_CHANNELS = ["facebook", "instagram", "instagram_story", "telegram", "google", "google_business", "linkedin"] as const;
export type SocialChannel = (typeof SOCIAL_CHANNELS)[number];

/** The channels staff tick in "Also post to" (instagram_story follows its own switch). */
export const SOCIAL_TICK_CHANNELS = ["facebook", "instagram", "telegram", "google", "google_business", "linkedin"] as const;
export type SocialTickChannel = (typeof SOCIAL_TICK_CHANNELS)[number];

/** post = a social post; url_updated / url_deleted = Google Indexing API notices (channel google only). */
export const SOCIAL_POST_ACTIONS = ["post", "url_updated", "url_deleted"] as const;
export type SocialPostAction = (typeof SOCIAL_POST_ACTIONS)[number];

/** queued → sending → posted | failed (retried until social.max_attempts) | skipped (switch off, not connected, no picture) | cancelled (by staff). */
export const SOCIAL_POST_STATUSES = ["queued", "sending", "posted", "failed", "skipped", "cancelled"] as const;
export type SocialPostStatus = (typeof SOCIAL_POST_STATUSES)[number];

/**
 * What was posted. requirement_post, news, blog_post, event = cms_entries; notice = announcements (public audience, not
 * partner requests); worker_story = worker_stories (approved; never the name, words or photo); training_batch = batches;
 * job = jobs (Google only); test = the Test post button on Social accounts (no source row).
 */
export const SOCIAL_SOURCE_TYPES = ["requirement_post", "news", "blog_post", "event", "notice", "worker_story", "training_batch", "job", "test"] as const;
export type SocialSourceType = (typeof SOCIAL_SOURCE_TYPES)[number];

export const socialPosts = pgTable(
  "social_posts",
  {
    id: pk(),
    channel: text({ enum: SOCIAL_CHANNELS }).notNull(),
    action: text({ enum: SOCIAL_POST_ACTIONS }).notNull().default("post"),
    sourceType: text({ enum: SOCIAL_SOURCE_TYPES }).notNull(),
    /** Id of the source row (no FK: several tables). Null only for test posts. */
    sourceId: uuid(),
    /** Snapshot for the log ("Requirement poster: Welders for Qatar"); never a person's name. */
    title: text().notNull(),
    /** Public page posted or notified (absolute URL, with its tracking tags). */
    url: text(),
    /** The caption as sent (filled when sending). */
    caption: text(),
    /** Prepared public JPEG (purpose social_image): 4:5 feed or 9:16 story. Reused on retries. */
    imageFileId: uuid().references(() => files.id, { onDelete: "set null" }),
    status: text({ enum: SOCIAL_POST_STATUSES }).notNull().default("queued"),
    attempts: smallint().notNull().default(0),
    /** When the task may (re)try it. */
    nextAttemptAt: tstz().notNull().defaultNow(),
    postedAt: tstz(),
    /** Id returned by the channel (Facebook post id, Instagram media id, Telegram message id). */
    externalId: text(),
    /** Link to the live post, when the channel gives one. */
    externalUrl: text(),
    /** Plain-English reason of the last failure or skip (never a token). */
    error: text(),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    index("social_posts_due_idx").on(t.status, t.nextAttemptAt),
    index("social_posts_source_idx").on(t.sourceType, t.sourceId),
    index("social_posts_channel_posted_idx").on(t.channel, t.postedAt),
    index("social_posts_created_idx").on(t.createdAt),
    index("social_posts_image_idx").on(t.imageFileId),
    index("social_posts_created_by_idx").on(t.createdByUserId),
    // One social post per item per channel (re-publishing never posts twice; staff retry the same row).
    uniqueIndex("social_posts_one_post_uq").on(t.channel, t.sourceType, t.sourceId).where(sql`${t.action} = 'post' and ${t.sourceId} is not null`),
    check("social_posts_source_chk", sql`(${t.sourceType} = 'test') = (${t.sourceId} is null)`),
    check("social_posts_google_action_chk", sql`(${t.channel} = 'google') = (${t.action} <> 'post')`),
    check("social_posts_job_google_chk", sql`${t.sourceType} <> 'job' or ${t.channel} = 'google'`),
    check("social_posts_title_chk", sql`btrim(${t.title}) <> '' and char_length(${t.title}) <= 300`),
    check("social_posts_posted_chk", sql`(${t.status} = 'posted') = (${t.postedAt} is not null)`),
    check("social_posts_attempts_chk", sql`${t.attempts} >= 0`),
    check("social_posts_error_chk", sql`${t.error} is null or char_length(${t.error}) <= 1000`),
  ],
);

export type SocialPostRow = typeof socialPosts.$inferSelect;
