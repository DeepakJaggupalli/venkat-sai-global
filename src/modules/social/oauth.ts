import "server-only";

import { absoluteUrl } from "@/lib/env";
import { logger } from "@/lib/logger";

import { saveRefreshedSocialTokens, type SocialOAuthTargets } from "./credentials";
import { SOCIAL_OAUTH_PROVIDER, socialOAuthCallbackPath, type SocialOAuthAccount } from "./rules";
import type { GoogleBusinessCredentials, LinkedInCredentials, SocialOAuthApp, SocialOAuthTokens } from "./types";

/**
 * OAuth of the Google Business Profile and LinkedIn Page accounts: the login address, the code exchange, token refresh
 * and revoke, the list of locations / Pages the login manages, and the authorised API call used by both adapters.
 * Tokens and the client secret are never logged, audited or put in error text; provider messages are shortened and
 * never echo a request.
 */

const TIMEOUT_MS = 20_000;
const ERROR_MAX = 300;
/** Refresh the access token when it expires within this time. */
const EARLY_REFRESH_MS = 5 * 60_000;

/** LinkedIn's versioned REST API (YYYYMM). LinkedIn supports each version for about a year: move it forward yearly. */
export const LINKEDIN_API_VERSION = "202610";
export const LINKEDIN_REST = "https://api.linkedin.com/rest";
export const LINKEDIN_HEADERS = { "LinkedIn-Version": LINKEDIN_API_VERSION, "X-Restli-Protocol-Version": "2.0.0" } as const;

const GOOGLE_ACCOUNTS_API = "https://mybusinessaccountmanagement.googleapis.com/v1";
export const GOOGLE_BUSINESS_INFO_API = "https://mybusinessbusinessinformation.googleapis.com/v1";

type Provider = { authorizeUrl: string; tokenUrl: string; revokeUrl: string; scope: string; extraParams: Record<string, string> };

const PROVIDERS: Record<SocialOAuthAccount, Provider> = {
  google_business: {
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    revokeUrl: "https://oauth2.googleapis.com/revoke",
    scope: "https://www.googleapis.com/auth/business.manage",
    // offline + consent: Google returns a refresh token, so posting keeps working after the 1-hour access token.
    extraParams: { access_type: "offline", prompt: "consent" },
  },
  linkedin: {
    authorizeUrl: "https://www.linkedin.com/oauth/v2/authorization",
    tokenUrl: "https://www.linkedin.com/oauth/v2/accessToken",
    revokeUrl: "https://www.linkedin.com/oauth/v2/revoke",
    scope: "w_organization_social r_organization_social rw_organization_admin",
    extraParams: {},
  },
};

export const SOCIAL_OAUTH_LOGIN_AGAIN = "The login has expired or was withdrawn. Log in again on Social accounts.";

function short(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > ERROR_MAX ? `${clean.slice(0, ERROR_MAX - 1)}…` : clean;
}

/** The redirect address registered in the provider's app (also shown on the card). */
export function socialOAuthRedirectUri(account: SocialOAuthAccount): string {
  return absoluteUrl(socialOAuthCallbackPath(account));
}

/** Where the owner's browser goes to log in and approve the app. */
export function socialOAuthAuthorizeUrl(account: SocialOAuthAccount, app: SocialOAuthApp, state: string): string {
  const provider = PROVIDERS[account];
  const url = new URL(provider.authorizeUrl);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", app.clientId);
  url.searchParams.set("redirect_uri", socialOAuthRedirectUri(account));
  url.searchParams.set("scope", provider.scope);
  url.searchParams.set("state", state);
  for (const [key, value] of Object.entries(provider.extraParams)) url.searchParams.set(key, value);
  return url.toString();
}

// ---------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------

export type SocialTokenOutcome = { ok: true; tokens: SocialOAuthTokens } | { ok: false; error: string; retryable: boolean };

type TokenResponse = { access_token?: string; expires_in?: number; refresh_token?: string; refresh_token_expires_in?: number; error?: string };

async function tokenRequest(account: SocialOAuthAccount, params: Record<string, string>): Promise<SocialTokenOutcome> {
  const name = SOCIAL_OAUTH_PROVIDER[account];
  let res: Response;
  try {
    res = await fetch(PROVIDERS[account].tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    logger.warn("social oauth: token request failed", { account });
    return { ok: false, error: `${name} did not answer in time. Try again in a few minutes.`, retryable: true };
  }
  const data = (await res.json().catch(() => null)) as TokenResponse | null;
  if (res.ok && data?.access_token && typeof data.expires_in === "number") {
    const now = Date.now();
    return {
      ok: true,
      tokens: {
        accessToken: data.access_token,
        expiresAt: now + data.expires_in * 1000,
        ...(data.refresh_token ? { refreshToken: data.refresh_token } : {}),
        ...(typeof data.refresh_token_expires_in === "number" ? { refreshExpiresAt: now + data.refresh_token_expires_in * 1000 } : {}),
      },
    };
  }
  if (res.status === 429 || res.status >= 500) return { ok: false, error: `${name} had a problem on its side. Try again in a few minutes.`, retryable: true };
  // Only the OAuth error code (a short fixed word such as invalid_grant) is kept; never the response body.
  const code = typeof data?.error === "string" && /^[a-z_]{1,40}$/.test(data.error) ? data.error : null;
  logger.warn("social oauth: token request refused", { account, status: res.status, code });
  if (code === "invalid_grant") return { ok: false, error: SOCIAL_OAUTH_LOGIN_AGAIN, retryable: false };
  if (code === "invalid_client" || code === "unauthorized_client") {
    return { ok: false, error: `${name} refused the client ID or secret. Save the app values again, then log in.`, retryable: false };
  }
  return { ok: false, error: `${name} refused the login${code ? ` (${code})` : ""}. Log in again on Social accounts.`, retryable: false };
}

/** Swap the code from the login for tokens (the code works once, for a few minutes). */
export function exchangeSocialOAuthCode(account: SocialOAuthAccount, app: SocialOAuthApp, code: string): Promise<SocialTokenOutcome> {
  return tokenRequest(account, {
    grant_type: "authorization_code",
    code,
    redirect_uri: socialOAuthRedirectUri(account),
    client_id: app.clientId,
    client_secret: app.clientSecret,
  });
}

function refreshTokens(account: SocialOAuthAccount, app: SocialOAuthApp, refreshToken: string): Promise<SocialTokenOutcome> {
  return tokenRequest(account, { grant_type: "refresh_token", refresh_token: refreshToken, client_id: app.clientId, client_secret: app.clientSecret });
}

/** Withdraw the login at the provider (best effort: a failure is only logged without details). */
export async function revokeSocialOAuthTokens(account: SocialOAuthAccount, stored: SocialOAuthApp & Partial<SocialOAuthTokens>): Promise<void> {
  const token = account === "google_business" ? (stored.refreshToken ?? stored.accessToken) : stored.accessToken;
  if (!token) return;
  const params: Record<string, string> = account === "google_business" ? { token } : { token, client_id: stored.clientId, client_secret: stored.clientSecret };
  try {
    const res = await fetch(PROVIDERS[account].revokeUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) logger.warn("social oauth: revoke refused", { account, status: res.status });
  } catch {
    logger.warn("social oauth: revoke request failed", { account });
  }
}

type OAuthCredentials = { google_business: GoogleBusinessCredentials; linkedin: LinkedInCredentials };

export type SocialTokenFailure = { ok: false; error: string; retryable: boolean; accountProblem: boolean };

/**
 * A usable access token. When it expires within 5 minutes (or `force`), it is refreshed and the new tokens are saved
 * (encrypted); the credentials object is updated in place so later posts of the same run use them.
 */
export async function freshAccessToken<A extends SocialOAuthAccount>(account: A, credentials: OAuthCredentials[A], force = false): Promise<{ ok: true; token: string } | SocialTokenFailure> {
  const now = Date.now();
  if (!force && credentials.expiresAt - EARLY_REFRESH_MS > now) return { ok: true, token: credentials.accessToken };
  if (!credentials.refreshToken || (credentials.refreshExpiresAt && credentials.refreshExpiresAt <= now)) {
    return { ok: false, error: SOCIAL_OAUTH_LOGIN_AGAIN, retryable: false, accountProblem: true };
  }
  const refreshed = await refreshTokens(account, credentials, credentials.refreshToken);
  if (!refreshed.ok) return { ok: false, error: refreshed.error, retryable: refreshed.retryable, accountProblem: !refreshed.retryable };
  Object.assign(credentials, {
    accessToken: refreshed.tokens.accessToken,
    expiresAt: refreshed.tokens.expiresAt,
    refreshToken: refreshed.tokens.refreshToken ?? credentials.refreshToken,
    ...(refreshed.tokens.refreshExpiresAt ? { refreshExpiresAt: refreshed.tokens.refreshExpiresAt } : {}),
  });
  try {
    await saveRefreshedSocialTokens(account, credentials);
  } catch (error) {
    // The new token still works for this run; the next run refreshes again.
    logger.warn("social oauth: refreshed tokens could not be saved", { account, errorName: error instanceof Error ? error.name : "unknown" });
  }
  return { ok: true, token: refreshed.tokens.accessToken };
}

// ---------------------------------------------------------------------------
// API calls
// ---------------------------------------------------------------------------

export type SocialApiResult<T> =
  | { kind: "ok"; status: number; data: T | null; headers: Headers }
  | { kind: "error"; status: number; message: string }
  | { kind: "network" }
  | ({ kind: "token" } & Omit<SocialTokenFailure, "ok">);

type ErrorBody = { error?: { message?: string } | string; message?: string };

/** One JSON request with a bearer token. The token is only in the header; the error keeps the provider's short message. */
export async function socialApiFetch<T>(url: string, token: string, init: { method?: "GET" | "POST"; body?: unknown; headers?: Record<string, string> } = {}): Promise<SocialApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method ?? "GET",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}`, ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}), ...init.headers },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    return { kind: "network" };
  }
  const text = await res.text().catch(() => "");
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (res.ok) return { kind: "ok", status: res.status, data: data as T | null, headers: res.headers };
  const body = data as ErrorBody | null;
  const message = typeof body?.error === "object" ? body.error?.message : typeof body?.message === "string" ? body.message : "";
  return { kind: "error", status: res.status, message: short(message ?? "") };
}

/** Run an API call with a fresh token; on 401 refresh once and try again, then ask the owner to log in again. */
export async function callWithSocialToken<A extends SocialOAuthAccount, T>(
  account: A,
  credentials: OAuthCredentials[A],
  call: (token: string) => Promise<SocialApiResult<T>>,
): Promise<SocialApiResult<T>> {
  const first = await freshAccessToken(account, credentials);
  if (!first.ok) return { kind: "token", error: first.error, retryable: first.retryable, accountProblem: first.accountProblem };
  const result = await call(first.token);
  if (result.kind !== "error" || result.status !== 401) return result;
  const second = await freshAccessToken(account, credentials, true);
  if (!second.ok) return { kind: "token", error: second.error, retryable: second.retryable, accountProblem: second.accountProblem };
  const again = await call(second.token);
  return again.kind === "error" && again.status === 401 ? { kind: "token", error: SOCIAL_OAUTH_LOGIN_AGAIN, retryable: false, accountProblem: true } : again;
}

/** A plain-English reason for a failed check or listing (never a token). */
export function socialApiProblem(account: SocialOAuthAccount, result: Exclude<SocialApiResult<unknown>, { kind: "ok" }>): string {
  const name = SOCIAL_OAUTH_PROVIDER[account];
  if (result.kind === "token") return result.error;
  if (result.kind === "network") return `${name} did not answer in time. Try again in a few minutes.`;
  if (result.status === 403) {
    return account === "google_business"
      ? "Google refused: the Business Profile API is not approved or not turned on for this Cloud project, or this login does not manage the profile."
      : "LinkedIn refused: the app is not approved for the Community Management API, or this login is not an admin of the Page.";
  }
  if (result.status === 429 || result.status >= 500) return `${name} is busy or had a problem on its side. Try again in a few minutes.`;
  return result.message ? `${name} refused: ${result.message}` : `${name} refused the request (error ${result.status}).`;
}

// ---------------------------------------------------------------------------
// What the login manages
// ---------------------------------------------------------------------------

export type SocialTargetsOutcome<A extends SocialOAuthAccount> = { ok: true; targets: SocialOAuthTargets[A][] } | { ok: false; error: string; notApproved: boolean };

const MAX_PARENTS = 10;
const MAX_TARGETS = 50;

/** Business Profile locations of every account the login manages (up to 50). */
export async function listGoogleBusinessLocations(token: string): Promise<SocialTargetsOutcome<"google_business">> {
  const accounts = await socialApiFetch<{ accounts?: { name?: string }[] }>(`${GOOGLE_ACCOUNTS_API}/accounts?pageSize=20`, token);
  if (accounts.kind !== "ok") return { ok: false, error: socialApiProblem("google_business", accounts), notApproved: accounts.kind === "error" && accounts.status === 403 };
  const accountIds = (accounts.data?.accounts ?? [])
    .map((a) => /^accounts\/(\d+)$/.exec(a.name ?? "")?.[1])
    .filter((id): id is string => Boolean(id))
    .slice(0, MAX_PARENTS);
  const targets: SocialOAuthTargets["google_business"][] = [];
  for (const accountId of accountIds) {
    const locations = await socialApiFetch<{ locations?: { name?: string; title?: string }[] }>(
      `${GOOGLE_BUSINESS_INFO_API}/accounts/${accountId}/locations?readMask=name,title&pageSize=100`,
      token,
    );
    if (locations.kind !== "ok") return { ok: false, error: socialApiProblem("google_business", locations), notApproved: locations.kind === "error" && locations.status === 403 };
    for (const location of locations.data?.locations ?? []) {
      const locationId = /^locations\/(\d+)$/.exec(location.name ?? "")?.[1];
      if (locationId) targets.push({ accountId, locationId, name: short(location.title ?? "") || `Location ${locationId}` });
    }
  }
  return { ok: true, targets: targets.slice(0, MAX_TARGETS) };
}

const LINKEDIN_POSTING_ROLES = new Set(["ADMINISTRATOR", "CONTENT_ADMINISTRATOR"]);

/** The name of one LinkedIn Page (null when it cannot be read). */
export async function linkedInOrganizationName(token: string, organizationUrn: string): Promise<SocialApiResult<{ localizedName?: string }>> {
  const id = /^urn:li:organization:(\d+)$/.exec(organizationUrn)?.[1];
  if (!id) return { kind: "error", status: 400, message: "Not a LinkedIn Page" };
  return socialApiFetch<{ localizedName?: string }>(`${LINKEDIN_REST}/organizations/${id}`, token, { headers: LINKEDIN_HEADERS });
}

/** LinkedIn Pages where the login is an admin or content admin (up to 50). */
export async function listLinkedInOrganizations(token: string): Promise<SocialTargetsOutcome<"linkedin">> {
  const acls = await socialApiFetch<{ elements?: { organization?: string; role?: string; state?: string }[] }>(
    `${LINKEDIN_REST}/organizationAcls?q=roleAssignee&state=APPROVED&count=100`,
    token,
    { headers: LINKEDIN_HEADERS },
  );
  if (acls.kind !== "ok") return { ok: false, error: socialApiProblem("linkedin", acls), notApproved: acls.kind === "error" && acls.status === 403 };
  const urns = [
    ...new Set(
      (acls.data?.elements ?? [])
        .filter((e) => LINKEDIN_POSTING_ROLES.has(e.role ?? "") && /^urn:li:organization:\d+$/.test(e.organization ?? ""))
        .map((e) => e.organization as string),
    ),
  ].slice(0, MAX_TARGETS);
  const targets: SocialOAuthTargets["linkedin"][] = [];
  for (const organizationUrn of urns) {
    const org = await linkedInOrganizationName(token, organizationUrn);
    const name = org.kind === "ok" ? short(org.data?.localizedName ?? "") : "";
    targets.push({ organizationUrn, name: name || `LinkedIn Page ${organizationUrn.split(":").pop()}` });
  }
  return { ok: true, targets };
}
