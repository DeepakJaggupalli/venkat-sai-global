/**
 * Post everywhere: shared types between the posting engine (x1), the Meta adapters and pictures (x2), the Telegram
 * and Google adapters (x3), the publish hooks and item details (x4) and the share kit (x5). Client-safe: types only.
 * Keep every exported name and shape; add optional fields only.
 */
import type { SocialChannel, SocialPostAction, SocialSourceType } from "@/db/schema/social-posts";

/** A published item that can be posted (never "test"). */
export type SocialSource = { type: Exclude<SocialSourceType, "test">; id: string };

/** Content types with ticks, default channels and caption templates ("job" is Google only). */
export type SocialContentType = Exclude<SocialSourceType, "test" | "job">;

/** One trade line as written on the poster; salary keeps its own currency text and is never added up or converted. */
export type SocialTradeLine = { trade: string; salary: string | null };

/**
 * What a post may say about an item (x4 loads it, x2 makes captions from it). Public facts only: never a candidate's
 * name, contact, words or photo.
 */
export type SocialSourceDetails = {
  source: SocialSource;
  /** "Requirement poster: Welders for Qatar" (log title). */
  label: string;
  title: string;
  /** Canonical public page, absolute, without tracking tags (Google gets exactly this). */
  url: string;
  /** Where people apply (absolute), when different from url. */
  applyUrl: string | null;
  summary: string | null;
  countryName: string | null;
  trades: SocialTradeLine[];
  /** Event date or batch start, already formatted. */
  dateText: string | null;
  /** Public image file (poster, cover); null = no picture (Instagram is skipped). */
  imageFileId: string | null;
};

/** Picture sizes: feed 4:5 and story 9:16 for Instagram; square, story and landscape for the share kit. */
export type SocialImageSize = "feed" | "story" | "square" | "landscape";

export type FacebookCredentials = { pageId: string; pageName?: string; pageToken: string };
/** Instagram professional account linked to the Facebook Page; posts with the Page token. */
export type InstagramCredentials = { igUserId: string; username?: string };
/** channel: "@name" or the numeric chat id (-100...). */
export type TelegramCredentials = { botToken: string; channel: string; channelTitle?: string };
/** From the service-account JSON: only what signing needs. */
export type GoogleCredentials = { clientEmail: string; privateKey: string; tokenUri?: string };

/** The provider app the owner registered for an OAuth account (app credentials, never a person's password). */
export type SocialOAuthApp = { clientId: string; clientSecret: string };
/** Tokens from the owner's login. Times are epoch milliseconds; LinkedIn gives a refresh token to approved apps only. */
export type SocialOAuthTokens = { accessToken: string; expiresAt: number; refreshToken?: string; refreshExpiresAt?: number };
/** The Business Profile location posts go to (ids without the "accounts/" and "locations/" prefixes). */
export type GoogleBusinessTarget = { accountId: string; locationId: string; name: string };
/** The LinkedIn Page posts go to (urn:li:organization:<id>). */
export type LinkedInTarget = { organizationUrn: string; name: string };
export type GoogleBusinessCredentials = SocialOAuthApp & SocialOAuthTokens & GoogleBusinessTarget;
export type LinkedInCredentials = SocialOAuthApp & SocialOAuthTokens & LinkedInTarget;

/** Decrypted credentials (server only; never logged, never sent to the browser). null = not connected. */
export type SocialCredentials = {
  facebook: FacebookCredentials | null;
  instagram: InstagramCredentials | null;
  telegram: TelegramCredentials | null;
  google: GoogleCredentials | null;
  /** Set only after the login and the choice of location (an app saved without a login is not connected). */
  google_business: GoogleBusinessCredentials | null;
  linkedin: LinkedInCredentials | null;
};

/** One queued row, ready to send (x1 builds it; caption already rendered by x2 for social channels). */
export type SocialSendJob = {
  postId: string;
  channel: SocialChannel;
  action: SocialPostAction;
  /** Absolute URL: with per-channel tracking tags for social channels, canonical for Google. */
  url: string | null;
  caption: string | null;
  title: string;
  /** Source picture (public file); the adapter prepares the size it needs. */
  sourceImageFileId: string | null;
  /** Picture already prepared on an earlier try (reuse it). */
  preparedImageFileId: string | null;
};

export type SocialSendResult =
  | { ok: true; externalId: string | null; externalUrl: string | null; preparedImageFileId?: string | null }
  | {
      ok: false;
      /** Plain English for the Posted to log; never a token or a raw response body. */
      error: string;
      /** true = try again later (rate limit, timeout, 5xx); false = failed now (bad token, rejected media). */
      retryable: boolean;
      retryAfterSeconds?: number;
      /** The account itself is broken (expired token): x1 marks the account status as error. */
      accountProblem?: boolean;
      preparedImageFileId?: string | null;
    };

export type SocialVerifyResult = { ok: true; name: string } | { ok: false; error: string };

/**
 * One adapter per channel (x2: facebook, instagram, instagram_story; x3: telegram, google; u2: google_business,
 * linkedin). Adapters never read settings or the database for credentials: x1 passes them. The OAuth adapters only
 * save back tokens they refreshed (../oauth, encrypted).
 */
export type SocialAdapter = {
  channel: SocialChannel;
  verify(credentials: SocialCredentials): Promise<SocialVerifyResult>;
  send(job: SocialSendJob, credentials: SocialCredentials): Promise<SocialSendResult>;
};
