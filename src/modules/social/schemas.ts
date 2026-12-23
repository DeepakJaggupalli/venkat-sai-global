import { z } from "zod";

import { SOCIAL_CHANNELS, SOCIAL_POST_STATUSES, SOCIAL_SOURCE_TYPES } from "@/db/schema/social-posts";
import { sp, type SearchParams } from "@/lib/http";
import { f } from "@/lib/validation";

import { SOCIAL_ACCOUNTS, SOCIAL_OAUTH_ACCOUNTS, SOCIAL_OAUTH_RESULTS, SOCIAL_TEST_POST_CHANNELS } from "./rules";

/**
 * Post everywhere form and filter schemas (client-safe). Account values are checked for shape only; Test connection
 * checks them with the channel. Error texts never repeat the value typed (it may be a token).
 */

const pageToken = z
  .string()
  .trim()
  .min(50, "This does not look like a Page access token (too short)")
  .max(1000, "This does not look like a Page access token (too long)")
  .regex(/^[A-Za-z0-9_\-.|]+$/, "Paste the token only, without spaces or quotes");

const facebookSchema = z.object({
  account: z.literal("facebook"),
  pageId: z.string().trim().regex(/^\d{5,30}$/, "The Page ID is a number (Page, About, Page transparency, or Meta Business Suite settings)"),
  pageToken,
});

const instagramSchema = z.object({
  account: z.literal("instagram"),
  igUserId: z.string().trim().regex(/^\d{5,30}$/, "The Instagram professional account ID is a number"),
});

const telegramSchema = z.object({
  account: z.literal("telegram"),
  botToken: z
    .string()
    .trim()
    .regex(/^\d{5,15}:[A-Za-z0-9_-]{30,60}$/, "Paste the bot token exactly as @BotFather sent it (numbers, a colon, then letters)"),
  channel: z
    .string()
    .trim()
    .regex(/^(@[A-Za-z][A-Za-z0-9_]{4,31}|-100\d{5,15})$/, "Enter the channel as @name or its number starting with -100"),
});

type ServiceAccountFields = { client_email?: unknown; private_key?: unknown; token_uri?: unknown };

const googleSchema = z.object({
  account: z.literal("google"),
  serviceAccountJson: z
    .string()
    .trim()
    .min(100, "Paste the whole service account key file (JSON)")
    .max(10_000, "This is too long for a service account key file")
    .transform((value, ctx) => {
      let parsed: ServiceAccountFields;
      try {
        parsed = JSON.parse(value) as ServiceAccountFields;
      } catch {
        ctx.addIssue({ code: "custom", message: "This is not valid JSON. Paste the whole key file as downloaded from Google Cloud" });
        return z.NEVER;
      }
      const email = typeof parsed.client_email === "string" ? parsed.client_email.trim() : "";
      const key = typeof parsed.private_key === "string" ? parsed.private_key : "";
      const tokenUri = typeof parsed.token_uri === "string" ? parsed.token_uri.trim() : "";
      if (!z.email().safeParse(email).success) {
        ctx.addIssue({ code: "custom", message: "The key file has no client_email. Download a JSON key of a service account" });
        return z.NEVER;
      }
      if (!key.includes("-----BEGIN PRIVATE KEY-----") || !key.includes("-----END PRIVATE KEY-----")) {
        ctx.addIssue({ code: "custom", message: "The key file has no private key. Download a new JSON key of the service account" });
        return z.NEVER;
      }
      if (tokenUri && !/^https:\/\/[^\s]+$/.test(tokenUri)) {
        ctx.addIssue({ code: "custom", message: "The token_uri in the key file is not an https address" });
        return z.NEVER;
      }
      return { clientEmail: email, privateKey: key, tokenUri: tokenUri || undefined };
    }),
});

/** Save and test one account (the hidden `account` field picks the shape). */
export const socialConnectSchema = z.discriminatedUnion("account", [facebookSchema, instagramSchema, telegramSchema, googleSchema]);
export type SocialConnectInput = z.output<typeof socialConnectSchema>;

export const socialAccountSchema = z.object({ account: f.enumOf(SOCIAL_ACCOUNTS) });

/**
 * The app of an OAuth account (Google Business Profile, LinkedIn Page): client ID and client secret from the
 * provider's developer console. App credentials only: the owner's password is typed at Google or LinkedIn, never here.
 */
export const socialOAuthAppSchema = z
  .object({
    account: f.enumOf(SOCIAL_OAUTH_ACCOUNTS),
    clientId: z
      .string()
      .trim()
      .min(8, "This does not look like a client ID (too short)")
      .max(200, "This does not look like a client ID (too long)")
      .regex(/^[A-Za-z0-9._-]+$/, "Paste the client ID only, without spaces or quotes"),
    clientSecret: z
      .string()
      .trim()
      .min(8, "This does not look like a client secret (too short)")
      .max(200, "This does not look like a client secret (too long)")
      .regex(/^[A-Za-z0-9._=+/-]+$/, "Paste the client secret only, without spaces or quotes"),
  })
  .superRefine((input, ctx) => {
    if (input.account === "google_business" && !/\.apps\.googleusercontent\.com$/.test(input.clientId)) {
      ctx.addIssue({ code: "custom", path: ["clientId"], message: "A Google client ID ends with .apps.googleusercontent.com" });
    }
  });
export type SocialOAuthAppInput = z.output<typeof socialOAuthAppSchema>;

/** The location or Page picked when one login manages several (checked against the saved list). */
export const socialOAuthChooseSchema = z.object({
  account: f.enumOf(SOCIAL_OAUTH_ACCOUNTS),
  choice: z.string().trim().min(3, "Choose one").max(200, "Choose one of the listed options"),
});

/** The result of a provider login shown on Social accounts (a fixed code, never text from the address). */
export const socialOAuthNoticeSchema = z.object({
  oauth: z.enum(SOCIAL_OAUTH_RESULTS).optional().catch(undefined),
  account: z.enum(SOCIAL_OAUTH_ACCOUNTS).optional().catch(undefined),
});
export const socialTestPostSchema = z.object({ channel: f.enumOf(SOCIAL_TEST_POST_CHANNELS) });
export const socialPostIdSchema = z.object({ id: f.uuid() });

const logSearchSchema = z.object({
  channel: z.enum(SOCIAL_CHANNELS).optional().catch(undefined),
  status: z.enum(SOCIAL_POST_STATUSES).optional().catch(undefined),
  sourceType: z.enum(SOCIAL_SOURCE_TYPES).optional().catch(undefined),
  sourceId: z.uuid().optional().catch(undefined),
});
export type SocialLogSearch = z.output<typeof logSearchSchema>;

/** Filters of the Posted to log from the URL (unknown values are dropped). */
export function parseSocialLogSearch(raw: SearchParams): SocialLogSearch {
  return logSearchSchema.parse({ channel: sp(raw, "channel"), status: sp(raw, "status"), sourceType: sp(raw, "sourceType"), sourceId: sp(raw, "sourceId") });
}
