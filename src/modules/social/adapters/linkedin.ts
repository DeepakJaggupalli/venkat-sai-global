import "server-only";

import { callWithSocialToken, LINKEDIN_HEADERS, LINKEDIN_REST, linkedInOrganizationName, socialApiFetch, socialApiProblem, type SocialApiResult } from "../oauth";
import type { LinkedInCredentials, SocialAdapter, SocialSendJob, SocialSendResult, SocialVerifyResult } from "../types";

/**
 * LinkedIn Page posting (Posts API, Community Management API): the caption as the post text and the page as a link
 * card, posted as our company Page. Authorised with the owner's login (OAuth tokens, refreshed and saved by ../oauth).
 * LinkedIn allows this only after it approves the app for the Community Management API.
 */

/** LinkedIn's limit for the post text. */
const COMMENTARY_MAX = 3000;
const ARTICLE_TITLE_MAX = 200;

const NOT_CONNECTED = "LinkedIn Page is not connected.";
const NOT_APPROVED = "The app is not approved for this, or the login does not manage this Page. Check the app's products, then log in again on Social accounts.";

/** Characters LinkedIn's post text format reads as markup; written with a backslash they print as typed. */
const RESERVED = /[\\|{}@[\]()<>#*_~]/g;

/**
 * The caption in LinkedIn's "little text" format: reserved characters escaped (unescaped ones can cut the post short),
 * #words written as real hashtags. Kept within 3000 characters without splitting an escape or a hashtag.
 */
export function linkedInCommentary(caption: string): string {
  const parts: string[] = [];
  let last = 0;
  for (const match of caption.matchAll(/(^|\s)#([\p{L}\p{N}]+)/gu)) {
    const start = match.index + match[1]!.length;
    parts.push(caption.slice(last, start).replace(RESERVED, (c) => `\\${c}`));
    parts.push(`{hashtag|\\#|${match[2]}}`);
    last = start + 1 + match[2]!.length;
  }
  parts.push(caption.slice(last).replace(RESERVED, (c) => `\\${c}`));
  let text = "";
  for (const part of parts) {
    if (text.length + part.length <= COMMENTARY_MAX) {
      text += part;
      continue;
    }
    // Fill to the limit at a word boundary of plain text; never cut inside a hashtag template.
    if (!part.startsWith("{hashtag|")) {
      const room = part.slice(0, COMMENTARY_MAX - text.length);
      const space = room.lastIndexOf(" ");
      text += (space > 0 ? room.slice(0, space) : room).replace(/\\$/, "");
    }
    break;
  }
  return text.trimEnd();
}

async function verify(credentials: LinkedInCredentials | null): Promise<SocialVerifyResult> {
  if (!credentials) return { ok: false, error: `${NOT_CONNECTED} Save the app values and log in with LinkedIn first.` };
  const result = await callWithSocialToken("linkedin", credentials, (token) => linkedInOrganizationName(token, credentials.organizationUrn));
  if (result.kind !== "ok") return { ok: false, error: socialApiProblem("linkedin", result) };
  return { ok: true, name: result.data?.localizedName?.trim() || credentials.name || "LinkedIn Page" };
}

function sendError(result: Exclude<SocialApiResult<unknown>, { kind: "ok" }>): SocialSendResult {
  if (result.kind === "token") return { ok: false, error: result.error, retryable: result.retryable, accountProblem: result.accountProblem };
  if (result.kind === "network") return { ok: false, error: "LinkedIn did not answer in time. The post will be tried again.", retryable: true };
  if (result.status === 403) return { ok: false, error: NOT_APPROVED, retryable: false, accountProblem: true };
  if (result.status === 429) return { ok: false, error: "LinkedIn asked us to slow down. The post will be tried again.", retryable: true };
  if (result.status >= 500) return { ok: false, error: "LinkedIn had a problem on its side. The post will be tried again.", retryable: true };
  return { ok: false, error: result.message ? `LinkedIn refused the post: ${result.message}` : `LinkedIn refused the post (error ${result.status}).`, retryable: false };
}

async function send(job: SocialSendJob, credentials: LinkedInCredentials | null): Promise<SocialSendResult> {
  if (!credentials) return { ok: false, error: NOT_CONNECTED, retryable: false, accountProblem: true };
  if (job.action !== "post") return { ok: false, error: "LinkedIn only takes posts.", retryable: false };
  if (!job.url) return { ok: false, error: "No page address to link to.", retryable: false };

  const body = {
    author: credentials.organizationUrn,
    commentary: linkedInCommentary((job.caption ?? job.title).trim()),
    visibility: "PUBLIC",
    distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
    content: { article: { source: job.url, title: job.title.trim().slice(0, ARTICLE_TITLE_MAX) } },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };
  const result = await callWithSocialToken("linkedin", credentials, (token) =>
    socialApiFetch<null>(`${LINKEDIN_REST}/posts`, token, { method: "POST", body, headers: LINKEDIN_HEADERS }),
  );
  if (result.kind !== "ok") return sendError(result);
  const urn = result.headers.get("x-restli-id");
  const validUrn = urn && /^urn:li:(share|ugcPost):\d+$/.test(urn) ? urn : null;
  return { ok: true, externalId: validUrn, externalUrl: validUrn ? `https://www.linkedin.com/feed/update/${validUrn}/` : null };
}

export const linkedInAdapter: SocialAdapter = {
  channel: "linkedin",
  verify: (credentials) => verify(credentials.linkedin),
  send: (job, credentials) => send(job, credentials.linkedin),
};
