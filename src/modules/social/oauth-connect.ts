import "server-only";

import { z } from "zod";

import { ActionError } from "@/lib/actions";
import { encryptField, randomToken, safeEqual, tryDecryptField } from "@/lib/crypto";
import { logger } from "@/lib/logger";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { isFeatureEnabled } from "@/modules/settings";

import { setSocialAccountStatus, verifyAndRecordSocialAccount } from "./accounts";
import { accountConnected, loadSocialCredentials, loadSocialOAuthStored, saveSocialOAuthStored, type SocialOAuthTargets } from "./credentials";
import {
  exchangeSocialOAuthCode,
  listGoogleBusinessLocations,
  listLinkedInOrganizations,
  revokeSocialOAuthTokens,
  socialOAuthAuthorizeUrl,
  type SocialTargetsOutcome,
} from "./oauth";
import { SOCIAL_ACCOUNT_LABELS, SOCIAL_ACCOUNT_SWITCH, SOCIAL_PATHS, type SocialOAuthAccount, type SocialOAuthResult } from "./rules";
import type { SocialOAuthAppInput } from "./schemas";
import type { GoogleBusinessCredentials, LinkedInCredentials, SocialOAuthApp, SocialOAuthTokens, SocialVerifyResult } from "./types";

/**
 * Connecting Google Business Profile and LinkedIn by logging in (settings.integrations, social.posting and the
 * account's own switch): save the app, start the login (random state in an encrypted httpOnly cookie bound to the
 * staff member), finish it on the callback (state check, code exchange, list of locations / Pages), and pick one
 * when the login manages several. Only tokens are stored, encrypted; audit metadata names the account only.
 */

export const SOCIAL_OAUTH_COOKIE = process.env.NODE_ENV === "production" ? "__Secure-vsg_social_oauth" : "vsg_social_oauth";
/** The cookie is sent only to the login routes. */
export const SOCIAL_OAUTH_COOKIE_PATH = `${SOCIAL_PATHS.accounts}/oauth`;
export const SOCIAL_OAUTH_TTL_SECONDS = 10 * 60;
const COOKIE_PURPOSE = "social-oauth";
const MAX_COOKIE_LENGTH = 4096;

const cookieSchema = z.object({
  p: z.literal(COOKIE_PURPOSE),
  account: z.enum(["google_business", "linkedin"]),
  state: z.string().min(32).max(200),
  userId: z.string().min(1).max(100),
  createdAt: z.number().int().positive(),
});

type OAuthCredentials = { google_business: GoogleBusinessCredentials; linkedin: LinkedInCredentials };

function assertCanConnect(ctx: StaffContext): void {
  if (!staffCan(ctx, "settings.integrations")) throw new ActionError("You do not have permission to connect social accounts.");
}

/** social.posting and the account's switch (the optional channels are not offered while off). */
export async function socialOAuthAccountOn(account: SocialOAuthAccount): Promise<boolean> {
  return (await isFeatureEnabled("social.posting")) && (await isFeatureEnabled(SOCIAL_ACCOUNT_SWITCH[account]));
}

async function assertAccountOn(account: SocialOAuthAccount): Promise<void> {
  if (!(await socialOAuthAccountOn(account))) throw new ActionError(`${SOCIAL_ACCOUNT_LABELS[account]} is switched off in Modules.`);
}

/** The value posted by the chooser for one location or Page. */
export function socialOAuthTargetKey<A extends SocialOAuthAccount>(account: A, target: SocialOAuthTargets[A]): string {
  if (account === "google_business") {
    const t = target as SocialOAuthTargets["google_business"];
    return `${t.accountId}/${t.locationId}`;
  }
  return (target as SocialOAuthTargets["linkedin"]).organizationUrn;
}

/**
 * Save the app's client ID and secret. Any earlier login is withdrawn and forgotten: a new app needs a new login.
 * Nothing is posted until the owner logs in and a location or Page is chosen.
 */
export async function saveSocialOAuthApp(ctx: StaffContext, input: SocialOAuthAppInput): Promise<void> {
  assertCanConnect(ctx);
  await assertAccountOn(input.account);
  const previous = await loadSocialOAuthStored(input.account);
  if (previous?.accessToken) await revokeSocialOAuthTokens(input.account, previous);
  await saveSocialOAuthStored(input.account, { clientId: input.clientId, clientSecret: input.clientSecret }, ctx.user.id);
  await setSocialAccountStatus(input.account, { state: "not_connected", checkedAt: new Date().toISOString() });
  await audit({ action: "social.account_app_saved", entityType: "social_account", actorUserId: ctx.user.id, metadata: { channel: input.account } });
}

/** The provider's login address and the sealed cookie value that the callback checks. */
export async function startSocialOAuth(ctx: StaffContext, account: SocialOAuthAccount): Promise<{ location: string; cookie: string }> {
  assertCanConnect(ctx);
  await assertAccountOn(account);
  const stored = await loadSocialOAuthStored(account);
  if (!stored) throw new ActionError("Save the client ID and client secret first.");
  const state = randomToken(32);
  const cookie = encryptField(JSON.stringify({ p: COOKIE_PURPOSE, account, state, userId: ctx.user.id, createdAt: Date.now() }));
  return { location: socialOAuthAuthorizeUrl(account, stored, state), cookie };
}

function stateMatches(cookie: string | undefined, account: SocialOAuthAccount, userId: string, received: string | undefined): boolean {
  if (!cookie || cookie.length > MAX_COOKIE_LENGTH || !received) return false;
  const json = tryDecryptField(cookie);
  if (!json) return false;
  let parsed: z.output<typeof cookieSchema>;
  try {
    const result = cookieSchema.safeParse(JSON.parse(json));
    if (!result.success) return false;
    parsed = result.data;
  } catch {
    return false;
  }
  const age = Date.now() - parsed.createdAt;
  if (age < -60_000 || age > SOCIAL_OAUTH_TTL_SECONDS * 1000) return false;
  return parsed.account === account && parsed.userId === userId && safeEqual(parsed.state, received);
}

function listTargets<A extends SocialOAuthAccount>(account: A, accessToken: string): Promise<SocialTargetsOutcome<A>> {
  return (account === "google_business" ? listGoogleBusinessLocations(accessToken) : listLinkedInOrganizations(accessToken)) as Promise<SocialTargetsOutcome<A>>;
}

/** Save the chosen location or Page with the tokens, then check it and store the result. */
async function connectTarget<A extends SocialOAuthAccount>(
  ctx: StaffContext,
  account: A,
  login: SocialOAuthApp & SocialOAuthTokens,
  target: SocialOAuthTargets[A],
): Promise<SocialVerifyResult> {
  const value = { ...login, ...target } as OAuthCredentials[A];
  await saveSocialOAuthStored(account, value, ctx.user.id);
  await audit({ action: "social.account_connected", entityType: "social_account", actorUserId: ctx.user.id, metadata: { channel: account } });
  // Settings reads are memoised per request: the check uses the values just saved, not a read back.
  const credentials = await loadSocialCredentials();
  if (account === "google_business") credentials.google_business = value as GoogleBusinessCredentials;
  else credentials.linkedin = value as LinkedInCredentials;
  return verifyAndRecordSocialAccount(account, credentials);
}

/**
 * The provider sent the owner back. Checks the state against the cookie (same staff member, under 10 minutes),
 * swaps the code for tokens and lists what the login manages: one location or Page is connected at once; several are
 * kept (encrypted) for the chooser; none or a refusal withdraws the login again. Returns a fixed result code.
 */
export async function finishSocialOAuth(
  ctx: StaffContext,
  account: SocialOAuthAccount,
  input: { code?: string; state?: string; error?: string },
  cookie: string | undefined,
): Promise<SocialOAuthResult> {
  assertCanConnect(ctx);
  await assertAccountOn(account);
  if (!stateMatches(cookie, account, ctx.user.id, input.state)) return "expired";
  if (input.error || !input.code) return "denied";
  const stored = await loadSocialOAuthStored(account);
  if (!stored) return "expired";
  const app: SocialOAuthApp = { clientId: stored.clientId, clientSecret: stored.clientSecret };

  const exchanged = await exchangeSocialOAuthCode(account, app, input.code);
  if (!exchanged.ok) return "failed";
  const login = { ...app, ...exchanged.tokens };

  const listed = await listTargets(account, login.accessToken);
  if (!listed.ok || !listed.targets.length) {
    // Withdraw only when nothing is connected yet: at Google (and often LinkedIn) the new login shares the grant of a
    // working connection, so withdrawing it after a failed "log in again" would silently break that connection.
    if (!accountConnected(await loadSocialCredentials(), account)) await revokeSocialOAuthTokens(account, login);
    if (!listed.ok) logger.warn("social oauth: could not list what the login manages", { account, notApproved: listed.notApproved });
    return !listed.ok ? (listed.notApproved ? "not_approved" : "failed") : "none";
  }
  if (listed.targets.length > 1) {
    await saveSocialOAuthStored(account, { ...login, choices: listed.targets }, ctx.user.id);
    await setSocialAccountStatus(account, { state: "not_connected", checkedAt: new Date().toISOString() });
    return "choose";
  }
  const result = await connectTarget(ctx, account, login, listed.targets[0]!);
  return result.ok ? "connected" : "check_failed";
}

/** The choices kept after a login that manages several locations or Pages (names only; null when there are none). */
export async function socialOAuthChoices<A extends SocialOAuthAccount>(account: A): Promise<{ value: string; label: string }[] | null> {
  const stored = await loadSocialOAuthStored(account);
  if (!stored?.accessToken || !stored.choices?.length) return null;
  return stored.choices.map((target) => ({ value: socialOAuthTargetKey(account, target), label: target.name }));
}

/** Connect the location or Page picked on the chooser (it must be one of the saved choices). */
export async function chooseSocialOAuthTarget(ctx: StaffContext, account: SocialOAuthAccount, choice: string): Promise<SocialVerifyResult> {
  assertCanConnect(ctx);
  await assertAccountOn(account);
  const stored = await loadSocialOAuthStored(account);
  if (!stored?.accessToken || !stored.expiresAt || !stored.choices?.length) throw new ActionError("The list has expired. Log in again on Social accounts.");
  const target = stored.choices.find((t) => socialOAuthTargetKey(account, t) === choice);
  if (!target) throw new ActionError("Choose one of the listed options.");
  const login: SocialOAuthApp & SocialOAuthTokens = {
    clientId: stored.clientId,
    clientSecret: stored.clientSecret,
    accessToken: stored.accessToken,
    expiresAt: stored.expiresAt,
    ...(stored.refreshToken ? { refreshToken: stored.refreshToken } : {}),
    ...(stored.refreshExpiresAt ? { refreshExpiresAt: stored.refreshExpiresAt } : {}),
  };
  return connectTarget(ctx, account, login, target);
}
