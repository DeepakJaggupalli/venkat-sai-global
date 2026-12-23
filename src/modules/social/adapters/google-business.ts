import "server-only";

import { logger } from "@/lib/logger";

import { prepareSocialImage, SocialImageError } from "../images";
import { callWithSocialToken, GOOGLE_BUSINESS_INFO_API, socialApiFetch, socialApiProblem, type SocialApiResult } from "../oauth";
import type { GoogleBusinessCredentials, SocialAdapter, SocialSendJob, SocialSendResult, SocialVerifyResult } from "../types";

/**
 * Google Business Profile: each post becomes an update ("local post") on our profile with the caption, a Learn more
 * button to the page and the picture when the item has one. Authorised with the owner's login (OAuth tokens, refreshed
 * and saved by ../oauth). Google allows this API only after it approves the Cloud project.
 */

const POSTS_API = "https://mybusiness.googleapis.com/v4";
/** Google's limit for the text of an update. */
const SUMMARY_MAX = 1500;

const NOT_CONNECTED = "Google Business Profile is not connected.";
const NOT_APPROVED = "The app is not approved for this, or the login does not manage this Business Profile. Check the API approval, then log in again on Social accounts.";

async function verify(credentials: GoogleBusinessCredentials | null): Promise<SocialVerifyResult> {
  if (!credentials) return { ok: false, error: `${NOT_CONNECTED} Save the app values and log in with Google first.` };
  const result = await callWithSocialToken("google_business", credentials, (token) =>
    socialApiFetch<{ title?: string }>(`${GOOGLE_BUSINESS_INFO_API}/locations/${credentials.locationId}?readMask=title`, token),
  );
  if (result.kind !== "ok") return { ok: false, error: socialApiProblem("google_business", result) };
  return { ok: true, name: result.data?.title?.trim() || credentials.name || `Location ${credentials.locationId}` };
}

/** A wide picture for the update (prepared once and reused on retries); null = post without one. */
async function pictureFor(job: SocialSendJob): Promise<{ fileId: string; url: string } | null> {
  if (!job.sourceImageFileId) return null;
  return prepareSocialImage(job.sourceImageFileId, "landscape");
}

function sendError(result: Exclude<SocialApiResult<unknown>, { kind: "ok" }>, preparedImageFileId: string | null): SocialSendResult {
  if (result.kind === "token") return { ok: false, error: result.error, retryable: result.retryable, accountProblem: result.accountProblem, preparedImageFileId };
  if (result.kind === "network") return { ok: false, error: "Google did not answer in time. The post will be tried again.", retryable: true, preparedImageFileId };
  if (result.status === 403 || result.status === 404) return { ok: false, error: NOT_APPROVED, retryable: false, accountProblem: true, preparedImageFileId };
  if (result.status === 429) return { ok: false, error: "Google asked us to slow down. The post will be tried again.", retryable: true, preparedImageFileId };
  if (result.status >= 500) return { ok: false, error: "Google had a problem on its side. The post will be tried again.", retryable: true, preparedImageFileId };
  return { ok: false, error: result.message ? `Google refused the update: ${result.message}` : `Google refused the update (error ${result.status}).`, retryable: false, preparedImageFileId };
}

async function send(job: SocialSendJob, credentials: GoogleBusinessCredentials | null): Promise<SocialSendResult> {
  if (!credentials) return { ok: false, error: NOT_CONNECTED, retryable: false, accountProblem: true };
  if (job.action !== "post") return { ok: false, error: "Google Business Profile only takes posts.", retryable: false };
  if (!job.url) return { ok: false, error: "No page address to link to.", retryable: false };

  let picture: { fileId: string; url: string } | null = null;
  try {
    picture = await pictureFor(job);
  } catch (error) {
    if (error instanceof SocialImageError && error.retryable) return { ok: false, error: error.message, retryable: true, preparedImageFileId: job.preparedImageFileId };
    // Any other picture problem never stops the update: it goes out without one.
    logger.warn("google-business: picture could not be prepared, posting without it", { postId: job.postId });
  }
  const preparedImageFileId = picture?.fileId ?? job.preparedImageFileId;

  const body = {
    languageCode: "en",
    topicType: "STANDARD",
    summary: (job.caption ?? job.title).trim().slice(0, SUMMARY_MAX),
    callToAction: { actionType: "LEARN_MORE", url: job.url },
    ...(picture ? { media: [{ mediaFormat: "PHOTO", sourceUrl: picture.url }] } : {}),
  };
  const result = await callWithSocialToken("google_business", credentials, (token) =>
    socialApiFetch<{ name?: string; searchUrl?: string }>(`${POSTS_API}/accounts/${credentials.accountId}/locations/${credentials.locationId}/localPosts`, token, {
      method: "POST",
      body,
    }),
  );
  if (result.kind !== "ok") return sendError(result, preparedImageFileId);
  const searchUrl = result.data?.searchUrl;
  return {
    ok: true,
    externalId: result.data?.name ?? null,
    externalUrl: searchUrl && /^https:\/\//i.test(searchUrl) ? searchUrl : null,
    preparedImageFileId,
  };
}

export const googleBusinessAdapter: SocialAdapter = {
  channel: "google_business",
  verify: (credentials) => verify(credentials.google_business),
  send: (job, credentials) => send(job, credentials.google_business),
};
