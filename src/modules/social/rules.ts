/**
 * Post everywhere: labels, switches, limits and paths of the posting engine (client-safe: no server imports).
 */
import type { FeatureKey } from "@/config/features";
import type { SettingKey } from "@/config/settings";
import type { SocialChannel, SocialPostStatus, SocialSourceType } from "@/db/schema/social-posts";

/** The accounts the owner connects on Social accounts (instagram_story posts through the Instagram account). */
export const SOCIAL_ACCOUNTS = ["facebook", "instagram", "telegram", "google"] as const;
export type SocialAccount = (typeof SOCIAL_ACCOUNTS)[number];

/** Channels with a Test post button (Google takes job pages only, so it has Test connection only). */
export const SOCIAL_TEST_POST_CHANNELS = ["facebook", "instagram", "telegram"] as const;
export type SocialTestPostChannel = (typeof SOCIAL_TEST_POST_CHANNELS)[number];

export const SOCIAL_ACCOUNT_LABELS: Record<SocialAccount, string> = {
  facebook: "Facebook Page",
  instagram: "Instagram",
  telegram: "Telegram channel",
  google: "Google job page notices",
};

export const SOCIAL_CHANNEL_LABELS: Record<SocialChannel, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  instagram_story: "Instagram story",
  telegram: "Telegram",
  google: "Google",
};

export const SOCIAL_STATUS_LABELS: Record<SocialPostStatus, string> = {
  queued: "Waiting",
  sending: "Sending",
  posted: "Posted",
  failed: "Failed",
  skipped: "Skipped",
  cancelled: "Cancelled",
};

export const SOCIAL_STATUS_TONES: Record<SocialPostStatus, "neutral" | "info" | "success" | "danger" | "warning"> = {
  queued: "info",
  sending: "info",
  posted: "success",
  failed: "danger",
  skipped: "warning",
  cancelled: "neutral",
};

export const SOCIAL_SOURCE_LABELS: Record<SocialSourceType, string> = {
  requirement_post: "Requirement poster",
  news: "News",
  blog_post: "Blog post",
  event: "Event",
  notice: "Notice",
  worker_story: "Worker story",
  training_batch: "Training batch",
  job: "Job",
  test: "Test post",
};

/** The switch of each channel (social.posting is the parent of all of them). */
export const SOCIAL_CHANNEL_SWITCH: Record<SocialChannel, FeatureKey> = {
  facebook: "social.facebook",
  instagram: "social.instagram",
  instagram_story: "social.instagram_story",
  telegram: "social.telegram",
  google: "social.google_indexing",
};

/** The switch shown on each account card. */
export const SOCIAL_ACCOUNT_SWITCH: Record<SocialAccount, FeatureKey> = {
  facebook: "social.facebook",
  instagram: "social.instagram",
  telegram: "social.telegram",
  google: "social.google_indexing",
};

/** The account a channel posts through. */
export function accountOf(channel: SocialChannel): SocialAccount {
  return channel === "instagram_story" ? "instagram" : channel;
}

/** Channels counted together for the rolling 24-hour limit of an account (feed posts and stories share Instagram's 50). */
export function channelsOfAccount(account: SocialAccount): SocialChannel[] {
  return account === "instagram" ? ["instagram", "instagram_story"] : [account];
}

export const SOCIAL_LIMIT_SETTING: Record<SocialAccount, SettingKey> = {
  facebook: "social.facebook_daily_limit",
  instagram: "social.instagram_daily_limit",
  telegram: "social.telegram_daily_limit",
  google: "social.google_daily_limit",
};

export const SOCIAL_CREDENTIALS_SETTING = {
  facebook: "social.facebook_credentials",
  instagram: "social.instagram_credentials",
  telegram: "social.telegram_credentials",
  google: "social.google_credentials",
} as const satisfies Record<SocialAccount, SettingKey>;

/** Settings edited with the limits form on Social accounts (group "Social accounts"). */
export const SOCIAL_LIMITS_GROUP = "Social accounts";

export const SOCIAL_PATHS = {
  log: "/admin/social",
  accounts: "/admin/social/accounts",
  captions: "/admin/social/captions",
  defaults: "/admin/social/defaults",
  shareKit: "/admin/social/share-kit",
  modules: "/admin/settings/modules",
} as const;

/** Posted to log filtered to one item (x4's "See in Posted to log" link uses the same parameters). */
export function socialLogHref(filters: { sourceType?: SocialSourceType; sourceId?: string; channel?: SocialChannel; status?: SocialPostStatus } = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  const query = params.toString();
  return query ? `${SOCIAL_PATHS.log}?${query}` : SOCIAL_PATHS.log;
}

/** The item's Command Centre page (null for test posts). */
export function socialItemAdminHref(sourceType: SocialSourceType, sourceId: string | null): string | null {
  if (!sourceId) return null;
  switch (sourceType) {
    case "requirement_post":
      return `/admin/content/requirement_posts/${sourceId}`;
    case "news":
      return `/admin/content/news/${sourceId}`;
    case "blog_post":
      return `/admin/content/blog_posts/${sourceId}`;
    case "event":
      return `/admin/content/events/${sourceId}`;
    case "notice":
      return `/admin/announcements/${sourceId}`;
    case "worker_story":
      return `/admin/reviews/stories/${sourceId}`;
    case "training_batch":
      return `/admin/training/batches/${sourceId}`;
    case "job":
      return `/admin/jobs/${sourceId}`;
    case "test":
      return null;
  }
}

/** Link printed in a social post: the canonical page with tracking tags (Google gets the canonical URL unchanged). */
export function trackedSocialUrl(url: string, channel: SocialChannel, sourceType: SocialSourceType): string {
  if (channel === "google") return url;
  try {
    const parsed = new URL(url);
    parsed.searchParams.set("utm_source", channel);
    parsed.searchParams.set("utm_medium", "social");
    parsed.searchParams.set("utm_campaign", sourceType);
    return parsed.toString();
  } catch {
    return url;
  }
}

/** Title of a test post (also shown in the Posted to log). */
export const SOCIAL_TEST_POST_TITLE = "Test post from Venkat Sai Global";

/** Rows stuck in "sending" longer than this (a crash mid-send) go back to the queue. */
export const SOCIAL_STUCK_SENDING_MINUTES = 15;

/** Rows sent per run of social.send_queued (the task runs every 5 minutes). */
export const SOCIAL_SEND_BATCH = 20;
