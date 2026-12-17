import "server-only";

import { logger } from "@/lib/logger";

import { prepareSocialImage, reusablePreparedImage, SocialImageError } from "../images";
import type { SocialAdapter, SocialCredentials, SocialImageSize, SocialSendJob, SocialSendResult, SocialVerifyResult } from "../types";

/**
 * Facebook Page and Instagram posting through the Meta Graph API (see README.md for the owner's setup and the
 * permissions). Facebook: a photo post with the caption, or a link post without a picture. Instagram: a media
 * container with the 4:5 feed picture (or the 9:16 story picture), then publish. Instagram posts with the Page token.
 * The token goes in the POST body or the query string, never in a log line; errors become plain English.
 */

/** One place to change the Graph API version. */
const GRAPH_API = "https://graph.facebook.com/v23.0";
const TIMEOUT_MS = 20_000;
const POLL_TRIES = 5;
const POLL_WAIT_MS = 3_000;
/** Meta's rate-limit windows are about an hour; Instagram's publishing quota is a rolling 24 hours. */
const RATE_LIMIT_WAIT_SECONDS = 3_600;

const RATE_LIMIT_CODES = new Set([4, 9, 17, 32, 613]);
const TRANSIENT_CODES = new Set([1, 2]);
/** Instagram's own picture problems (size, ratio, format, download). */
const MEDIA_CODES = new Set([36000, 36001, 36003, 36004, 9004]);
const PERMISSION_RE = /\b(pages_[a-z_]+|instagram_[a-z_]+|business_management|publish_[a-z_]+)\b/;

const NO_PICTURE = "Instagram needs a picture. Add a poster or cover picture.";
const BAD_PICTURE = "Instagram could not use the picture (size or format).";
const FB_NOT_CONNECTED = "The Facebook Page is not connected. Connect it on Social accounts.";
const IG_NOT_CONNECTED = "Instagram is not connected. Connect the Facebook Page first, then the Instagram account.";

type Platform = "Facebook" | "Instagram";
type GraphError = { message?: string; code?: number; error_subcode?: number; is_transient?: boolean; fbtrace_id?: string };
type Failure = { kind: "api"; status: number; error: GraphError } | { kind: "network" };
type Outcome<T> = { kind: "ok"; data: T } | Failure;

/** What the call needs, for the "Missing permission" text when Meta does not name it. */
type CallContext = { platform: Platform; permission: string };

async function graph<T>(method: "GET" | "POST", path: string, token: string, params: Record<string, string>, ctx: CallContext): Promise<Outcome<T>> {
  const url = new URL(`${GRAPH_API}/${path.split("/").map(encodeURIComponent).join("/")}`);
  const body = new URLSearchParams({ ...params, access_token: token });
  if (method === "GET") url.search = body.toString();
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      body: method === "POST" ? body : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    // Timeout or network failure; the error may carry the URL (and so the token): never log it.
    logger.warn("meta: request failed", { platform: ctx.platform, method });
    return { kind: "network" };
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  const error = data && typeof data === "object" && "error" in data ? ((data as { error: GraphError }).error ?? {}) : null;
  if (res.ok && data && !error) return { kind: "ok", data: data as T };
  const failure: Failure = { kind: "api", status: res.status, error: error ?? {} };
  logger.warn("meta: graph error", { platform: ctx.platform, status: res.status, code: error?.code, subcode: error?.error_subcode, fbtraceId: error?.fbtrace_id });
  return failure;
}

/** Plain-English reason for the Posted to log (never Meta's raw body or the token). */
function describe(failure: Failure, ctx: CallContext): Omit<Extract<SocialSendResult, { ok: false }>, "ok" | "preparedImageFileId"> {
  if (failure.kind === "network") return { error: `${ctx.platform} did not answer in time. The post will be tried again.`, retryable: true };
  const { status, error } = failure;
  const code = error.code ?? 0;
  const sub = error.error_subcode ?? 0;
  if (code === 190) return { error: "The Facebook Page token has expired or was revoked. Connect the Page again.", retryable: false, accountProblem: true };
  if (code === 10 || (code >= 200 && code <= 299)) {
    const named = error.message?.match(PERMISSION_RE)?.[1] ?? ctx.permission;
    return { error: `Missing permission: ${named}. Give the Meta app this permission and connect the Page again.`, retryable: false, accountProblem: true };
  }
  if (sub === 2207042 || RATE_LIMIT_CODES.has(code) || status === 429) {
    return { error: `${ctx.platform} limit reached for now. The post will be tried again later.`, retryable: true, retryAfterSeconds: RATE_LIMIT_WAIT_SECONDS };
  }
  if (sub === 2207001 || sub === 2207003) return { error: "Instagram took too long to fetch the picture. The post will be tried again.", retryable: true };
  if (MEDIA_CODES.has(code) || (sub >= 2207000 && sub <= 2207999)) return { error: BAD_PICTURE, retryable: false };
  if (code === 100 && sub === 33) {
    return { error: `The ${ctx.platform === "Facebook" ? "Page" : "Instagram account"} was not found or the token cannot reach it. Check the id and connect again.`, retryable: false, accountProblem: true };
  }
  if (status >= 500 || error.is_transient || TRANSIENT_CODES.has(code)) return { error: `${ctx.platform} had a problem on its side. The post will be tried again.`, retryable: true };
  return { error: `${ctx.platform} refused the post (error ${code || status}${sub ? `/${sub}` : ""}).`, retryable: false };
}

function failed(failure: Failure, ctx: CallContext, preparedImageFileId: string | null): SocialSendResult {
  return { ok: false, ...describe(failure, ctx), preparedImageFileId };
}

function verifyFailed(failure: Failure, ctx: CallContext): SocialVerifyResult {
  return { ok: false, error: describe(failure, ctx).error };
}

/** The picture prepared on an earlier try (same size), else a fresh one from the source. null = no source picture. */
async function picture(job: SocialSendJob, size: SocialImageSize): Promise<{ fileId: string; url: string } | null> {
  const reused = await reusablePreparedImage(job.preparedImageFileId, size);
  if (reused) return reused;
  return job.sourceImageFileId ? prepareSocialImage(job.sourceImageFileId, size) : null;
}

function pictureFailed(error: unknown, preparedImageFileId: string | null): SocialSendResult {
  if (error instanceof SocialImageError) return { ok: false, error: error.message, retryable: error.retryable, preparedImageFileId };
  logger.warn("meta: picture could not be prepared", { error });
  return { ok: false, error: "The picture could not be prepared. The post will be tried again.", retryable: true, preparedImageFileId };
}

const captionOf = (job: SocialSendJob): string => job.caption?.trim() || [job.title, job.url].filter(Boolean).join("\n\n");

// ---------------------------------------------------------------------------------------------------------------
// Facebook Page

const FB_POST: CallContext = { platform: "Facebook", permission: "pages_manage_posts" };
const FB_READ: CallContext = { platform: "Facebook", permission: "pages_read_engagement" };

async function sendFacebook(job: SocialSendJob, credentials: SocialCredentials): Promise<SocialSendResult> {
  const fb = credentials.facebook;
  if (!fb?.pageId || !fb.pageToken) return { ok: false, error: FB_NOT_CONNECTED, retryable: false };

  let photo: { fileId: string; url: string } | null = null;
  try {
    photo = await picture(job, "feed");
  } catch (error) {
    // A picture problem never stops the Facebook post: it goes out as a link post instead.
    logger.warn("meta: facebook picture unavailable, posting the link", { postId: job.postId, error: error instanceof SocialImageError ? error.message : "unknown" });
  }
  const preparedImageFileId = photo?.fileId ?? job.preparedImageFileId;
  const message = captionOf(job);

  if (photo) {
    const outcome = await graph<{ id: string; post_id?: string }>("POST", `${fb.pageId}/photos`, fb.pageToken, { url: photo.url, caption: message }, FB_POST);
    if (outcome.kind !== "ok") return failed(outcome, FB_POST, preparedImageFileId);
    const postId = outcome.data.post_id ?? outcome.data.id;
    return { ok: true, externalId: postId, externalUrl: `https://www.facebook.com/${postId}`, preparedImageFileId };
  }

  const params: Record<string, string> = { message };
  if (job.url) params.link = job.url;
  const outcome = await graph<{ id: string }>("POST", `${fb.pageId}/feed`, fb.pageToken, params, FB_POST);
  if (outcome.kind !== "ok") return failed(outcome, FB_POST, preparedImageFileId);
  return { ok: true, externalId: outcome.data.id, externalUrl: `https://www.facebook.com/${outcome.data.id}`, preparedImageFileId };
}

async function verifyFacebook(credentials: SocialCredentials): Promise<SocialVerifyResult> {
  const fb = credentials.facebook;
  if (!fb?.pageId || !fb.pageToken) return { ok: false, error: FB_NOT_CONNECTED };
  const outcome = await graph<{ name?: string }>("GET", fb.pageId, fb.pageToken, { fields: "name" }, FB_READ);
  if (outcome.kind !== "ok") return verifyFailed(outcome, FB_READ);
  return { ok: true, name: outcome.data.name?.trim() || fb.pageName || "Facebook Page" };
}

// ---------------------------------------------------------------------------------------------------------------
// Instagram (feed and story)

const IG_POST: CallContext = { platform: "Instagram", permission: "instagram_content_publish" };
const IG_READ: CallContext = { platform: "Instagram", permission: "instagram_basic" };

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function instagramAccount(credentials: SocialCredentials): { igUserId: string; token: string } | null {
  const token = credentials.facebook?.pageToken;
  const igUserId = credentials.instagram?.igUserId;
  return token && igUserId ? { igUserId, token } : null;
}

/** null = room to publish; otherwise the result to return (quota used up, or the check itself failed). */
async function quotaBlock(igUserId: string, token: string, preparedImageFileId: string | null): Promise<SocialSendResult | null> {
  const outcome = await graph<{ data?: { quota_usage?: number; config?: { quota_total?: number } }[] }>(
    "GET",
    `${igUserId}/content_publishing_limit`,
    token,
    { fields: "quota_usage,config" },
    IG_POST,
  );
  if (outcome.kind !== "ok") return failed(outcome, IG_POST, preparedImageFileId);
  const usage = outcome.data.data?.[0];
  const total = usage?.config?.quota_total;
  if (typeof usage?.quota_usage === "number" && typeof total === "number" && usage.quota_usage >= total) {
    return { ok: false, error: `Instagram's limit of ${total} posts in 24 hours is reached. The post will be tried again later.`, retryable: true, retryAfterSeconds: RATE_LIMIT_WAIT_SECONDS, preparedImageFileId };
  }
  return null;
}

async function sendInstagram(job: SocialSendJob, credentials: SocialCredentials, story: boolean): Promise<SocialSendResult> {
  const account = instagramAccount(credentials);
  if (!account) return { ok: false, error: IG_NOT_CONNECTED, retryable: false };
  const { igUserId, token } = account;
  if (!job.sourceImageFileId && !job.preparedImageFileId) return { ok: false, error: NO_PICTURE, retryable: false };

  const blocked = await quotaBlock(igUserId, token, job.preparedImageFileId);
  if (blocked) return blocked;

  let image: { fileId: string; url: string } | null;
  try {
    image = await picture(job, story ? "story" : "feed");
  } catch (error) {
    return pictureFailed(error, job.preparedImageFileId);
  }
  if (!image) return { ok: false, error: NO_PICTURE, retryable: false };
  const preparedImageFileId = image.fileId;

  const params: Record<string, string> = story ? { image_url: image.url, media_type: "STORIES" } : { image_url: image.url, caption: captionOf(job) };
  const container = await graph<{ id: string }>("POST", `${igUserId}/media`, token, params, IG_POST);
  if (container.kind !== "ok") return failed(container, IG_POST, preparedImageFileId);

  let ready = false;
  for (let i = 0; i < POLL_TRIES && !ready; i++) {
    await wait(POLL_WAIT_MS);
    const status = await graph<{ status_code?: string }>("GET", container.data.id, token, { fields: "status_code" }, IG_POST);
    if (status.kind !== "ok") return failed(status, IG_POST, preparedImageFileId);
    const code = status.data.status_code;
    if (code === "ERROR" || code === "EXPIRED") return { ok: false, error: BAD_PICTURE, retryable: false, preparedImageFileId };
    ready = code === "FINISHED" || code === "PUBLISHED";
  }
  if (!ready) return { ok: false, error: "Instagram is still processing the picture. The post will be tried again.", retryable: true, preparedImageFileId };

  const published = await graph<{ id: string }>("POST", `${igUserId}/media_publish`, token, { creation_id: container.data.id }, IG_POST);
  if (published.kind !== "ok") return failed(published, IG_POST, preparedImageFileId);
  const mediaId = published.data.id;
  // The post is live; a missing permalink only leaves the log without a link.
  const link = await graph<{ permalink?: string }>("GET", mediaId, token, { fields: "permalink" }, IG_READ);
  const permalink = link.kind === "ok" && link.data.permalink?.startsWith("https://") ? link.data.permalink : null;
  return { ok: true, externalId: mediaId, externalUrl: permalink, preparedImageFileId };
}

async function verifyInstagram(credentials: SocialCredentials): Promise<SocialVerifyResult> {
  const account = instagramAccount(credentials);
  if (!account) return { ok: false, error: IG_NOT_CONNECTED };
  const outcome = await graph<{ username?: string }>("GET", account.igUserId, account.token, { fields: "username" }, IG_READ);
  if (outcome.kind !== "ok") return verifyFailed(outcome, IG_READ);
  const username = outcome.data.username?.trim() || credentials.instagram?.username;
  return { ok: true, name: username ? `@${username.replace(/^@/, "")}` : "Instagram account" };
}

export const facebookAdapter: SocialAdapter = { channel: "facebook", verify: verifyFacebook, send: sendFacebook };
export const instagramAdapter: SocialAdapter = { channel: "instagram", verify: verifyInstagram, send: (job, credentials) => sendInstagram(job, credentials, false) };
export const instagramStoryAdapter: SocialAdapter = { channel: "instagram_story", verify: verifyInstagram, send: (job, credentials) => sendInstagram(job, credentials, true) };
