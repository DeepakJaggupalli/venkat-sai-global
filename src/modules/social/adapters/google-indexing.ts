import "server-only";

import { createSign } from "node:crypto";

import { absoluteUrl } from "@/lib/env";
import { logger } from "@/lib/logger";

import type { GoogleCredentials, SocialAdapter, SocialSendJob, SocialSendResult, SocialVerifyResult } from "../types";

/**
 * Google Indexing API: tells Google a job page was published (URL_UPDATED) or taken down (URL_DELETED). Google allows
 * it only for JobPosting (and livestream) pages, so only job and requirement pages are queued here. Authorised with
 * the owner's service-account key (JWT signed with node:crypto, no extra package). IndexNow (Bing) stays separate.
 * The private key and access tokens are never logged or put in error text.
 */

const SCOPE = "https://www.googleapis.com/auth/indexing";
const DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token";
const PUBLISH_URL = "https://indexing.googleapis.com/v3/urlNotifications:publish";
const TIMEOUT_MS = 20_000;
const TOKEN_LIFETIME_SECONDS = 3600;
/** Refresh the cached access token this long before Google's expiry. */
const EARLY_REFRESH_MS = 60_000;
const ERROR_MAX = 300;

const NO_ANSWER = "Google did not answer in time. The notice will be tried again.";
const BAD_KEY = "Google refused the service-account key (it may have been deleted). Download a new JSON key and connect again.";
const NOT_OWNER = "Google refused: add the service account as an Owner of the site in Search Console";
const API_OFF = "Google refused: turn on the Web Search Indexing API in the Google Cloud project of the service account";

/** Access tokens in module memory, per service account. */
const tokenCache = new Map<string, { token: string; expiresAt: number }>();

type TokenOutcome = { ok: true; token: string } | { ok: false; error: string; retryable: boolean; accountProblem: boolean };

function base64url(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url");
}

function short(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > ERROR_MAX ? `${clean.slice(0, ERROR_MAX - 1)}…` : clean;
}

/** Only Google's own token endpoint receives the signed assertion. */
function tokenUri(credentials: GoogleCredentials): string {
  const uri = credentials.tokenUri?.trim();
  return uri && /^https:\/\/oauth2\.googleapis\.com\//.test(uri) ? uri : DEFAULT_TOKEN_URI;
}

function signedAssertion(credentials: GoogleCredentials, audience: string): string | null {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(JSON.stringify({ iss: credentials.clientEmail, scope: SCOPE, aud: audience, iat: now, exp: now + TOKEN_LIFETIME_SECONDS }));
  try {
    // Keys pasted from the JSON file sometimes keep "\n" as two characters.
    const key = credentials.privateKey.replace(/\\n/g, "\n");
    const signature = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(key);
    return `${header}.${claims}.${base64url(signature)}`;
  } catch {
    return null;
  }
}

async function accessToken(credentials: GoogleCredentials): Promise<TokenOutcome> {
  const cached = tokenCache.get(credentials.clientEmail);
  if (cached && cached.expiresAt - EARLY_REFRESH_MS > Date.now()) return { ok: true, token: cached.token };

  const audience = tokenUri(credentials);
  const assertion = signedAssertion(credentials, audience);
  if (!assertion) return { ok: false, error: "The service-account key could not be read. Upload the whole JSON key file again.", retryable: false, accountProblem: true };

  let res: Response;
  try {
    res = await fetch(audience, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    logger.warn("google-indexing: token request failed");
    return { ok: false, error: NO_ANSWER, retryable: true, accountProblem: false };
  }
  const data = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number; error?: string } | null;
  if (res.ok && data?.access_token) {
    const expiresAt = Date.now() + (data.expires_in ?? TOKEN_LIFETIME_SECONDS) * 1000;
    tokenCache.set(credentials.clientEmail, { token: data.access_token, expiresAt });
    return { ok: true, token: data.access_token };
  }
  tokenCache.delete(credentials.clientEmail);
  if (res.status >= 500 || res.status === 429) return { ok: false, error: NO_ANSWER, retryable: true, accountProblem: false };
  return { ok: false, error: BAD_KEY, retryable: false, accountProblem: true };
}

function connected(credentials: GoogleCredentials | null): credentials is GoogleCredentials {
  return Boolean(credentials?.clientEmail && credentials.privateKey);
}

async function verify(credentials: GoogleCredentials | null): Promise<SocialVerifyResult> {
  if (!connected(credentials)) return { ok: false, error: "Google is not connected. Upload the service-account JSON key first." };
  // Getting an access token proves the key works; no notice is sent.
  tokenCache.delete(credentials.clientEmail);
  const token = await accessToken(credentials);
  return token.ok ? { ok: true, name: credentials.clientEmail } : { ok: false, error: token.error };
}

/** True when the URL is on our own site (Google is never told about anyone else's page). */
function onOurSite(url: string): boolean {
  try {
    return new URL(url).origin === new URL(absoluteUrl("/")).origin;
  } catch {
    return false;
  }
}

type GoogleError = { error?: { message?: string; status?: string; details?: { reason?: string }[] } };

async function send(job: SocialSendJob, credentials: GoogleCredentials | null): Promise<SocialSendResult> {
  if (!connected(credentials)) return { ok: false, error: "Google is not connected.", retryable: false, accountProblem: true };
  if (job.action === "post") return { ok: false, error: "Google only takes job page notices.", retryable: false };
  if (!job.url || !onOurSite(job.url)) return { ok: false, error: "Only pages on our own website can be sent to Google.", retryable: false };

  const token = await accessToken(credentials);
  if (!token.ok) return { ok: false, error: token.error, retryable: token.retryable, accountProblem: token.accountProblem };

  const type = job.action === "url_deleted" ? "URL_DELETED" : "URL_UPDATED";
  let res: Response;
  try {
    res = await fetch(PUBLISH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token.token}` },
      body: JSON.stringify({ url: job.url, type }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    logger.warn("google-indexing: publish request failed", { postId: job.postId });
    return { ok: false, error: NO_ANSWER, retryable: true };
  }

  if (res.ok) {
    const data = (await res.json().catch(() => null)) as { urlNotificationMetadata?: { latestUpdate?: { notifyTime?: string }; latestRemove?: { notifyTime?: string } } } | null;
    const meta = data?.urlNotificationMetadata;
    const notifyTime = (type === "URL_DELETED" ? meta?.latestRemove?.notifyTime : meta?.latestUpdate?.notifyTime) ?? null;
    return { ok: true, externalId: notifyTime, externalUrl: null };
  }

  const body = (await res.json().catch(() => null)) as GoogleError | null;
  const message = short(body?.error?.message ?? "");
  if (res.status === 401) {
    // The cached token was refused early: drop it so the next try signs in again.
    tokenCache.delete(credentials.clientEmail);
    return { ok: false, error: "Google asked us to sign in again. The notice will be tried again.", retryable: true };
  }
  if (res.status === 429) return { ok: false, error: "Google's daily limit for job page notices was reached. The notice will be tried again.", retryable: true };
  if (res.status === 403) {
    const apiOff = /has not been used|is disabled|SERVICE_DISABLED/i.test(message) || body?.error?.details?.some((d) => d.reason === "SERVICE_DISABLED");
    return { ok: false, error: apiOff ? API_OFF : NOT_OWNER, retryable: false, accountProblem: true };
  }
  if (res.status >= 500) return { ok: false, error: "Google had a problem on its side. The notice will be tried again.", retryable: true };
  return { ok: false, error: message ? `Google refused the notice: ${message}` : `Google refused the notice (error ${res.status}).`, retryable: false };
}

export const googleIndexingAdapter: SocialAdapter = {
  channel: "google",
  verify: (credentials) => verify(credentials.google),
  send: (job, credentials) => send(job, credentials.google),
};
