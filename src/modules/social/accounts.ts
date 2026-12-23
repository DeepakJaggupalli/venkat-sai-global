import "server-only";

import { eq } from "drizzle-orm";

import type { SocialAccountStatusSetting } from "@/config/settings";
import { db } from "@/db";
import { platformSettings } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSetting, isFeatureEnabled, setSetting } from "@/modules/settings";

import { SOCIAL_ADAPTERS } from "./adapters";
import { accountConnected, clearSocialCredentials, loadSocialCredentials, loadSocialOAuthStored, saveSocialCredentials } from "./credentials";
import { revokeSocialOAuthTokens } from "./oauth";
import { isSocialOAuthAccount, SOCIAL_ACCOUNT_LABELS, SOCIAL_ACCOUNT_SWITCH, SOCIAL_ACCOUNTS, type SocialAccount } from "./rules";
import type { SocialConnectInput } from "./schemas";
import type { SocialCredentials, SocialVerifyResult } from "./types";

/**
 * Social accounts: connect (save encrypted, then test), test connection, disconnect and the status shown per card.
 * Callers authorise (settings.integrations); this file re-checks the permission and the posting switch.
 * Google Business Profile and LinkedIn connect by logging in (oauth-connect.ts); their disconnect also withdraws the
 * login at the provider.
 */

export type SocialAccountState = "switched_off" | "not_connected" | "connected" | "error";

export type SocialAccountOverview = {
  account: SocialAccount;
  label: string;
  state: SocialAccountState;
  /** Page, account or channel name from the last successful check. */
  name: string | null;
  checkedAt: Date | null;
  error: string | null;
  /** Saved values exist (shown as "saved", never sent to the browser). For OAuth accounts: the app is saved. */
  saved: boolean;
  /** Instagram only: Facebook must be connected first. */
  needsFacebook: boolean;
  /** OAuth accounts only: the login is done but a location or Page still has to be chosen. */
  choosing: boolean;
};

/** One account's last check (the setting's type lists the first four accounts; the same shape serves all of them). */
type StatusEntry = NonNullable<SocialAccountStatusSetting["facebook"]>;
type StatusMap = Partial<Record<SocialAccount, StatusEntry>>;

function assertCanConnect(ctx: StaffContext): void {
  if (!staffCan(ctx, "settings.integrations")) throw new ActionError("You do not have permission to connect social accounts.");
}

async function assertPostingOn(): Promise<void> {
  if (!(await isFeatureEnabled("social.posting"))) throw new ActionError("Post everywhere is switched off in Modules.");
}

/**
 * Store the last check of one account (Test connection, connect, or a send that found the account broken). Reads the
 * stored value fresh (not the per-request settings memo), so a second write in the same run keeps the first one.
 */
export async function setSocialAccountStatus(account: SocialAccount, entry: StatusEntry): Promise<void> {
  const [row] = await db.select({ value: platformSettings.value }).from(platformSettings).where(eq(platformSettings.key, "social.account_status")).limit(1);
  const current = (row?.value ?? {}) as StatusMap;
  const error = entry.error ? entry.error.slice(0, 300) : undefined;
  const next: StatusMap = { ...current, [account]: { ...entry, error } };
  await setSetting("social.account_status", next as SocialAccountStatusSetting, null);
}

/** Plain-English status of every account for the Social accounts page (no secrets). */
export async function getSocialAccountsOverview(): Promise<SocialAccountOverview[]> {
  const [credentials, status, googleBusiness, linkedin, ...switches] = await Promise.all([
    loadSocialCredentials(),
    getSetting("social.account_status") as Promise<StatusMap>,
    loadSocialOAuthStored("google_business"),
    loadSocialOAuthStored("linkedin"),
    ...SOCIAL_ACCOUNTS.map((account) => isFeatureEnabled(SOCIAL_ACCOUNT_SWITCH[account])),
  ]);
  const oauthStored = { google_business: googleBusiness, linkedin };
  return SOCIAL_ACCOUNTS.map((account, i): SocialAccountOverview => {
    const entry = status[account];
    const stored = isSocialOAuthAccount(account) ? oauthStored[account] : null;
    const saved = isSocialOAuthAccount(account) ? Boolean(stored) : Boolean(credentials[account]);
    const connected = accountConnected(credentials, account);
    const state: SocialAccountState = !switches[i] ? "switched_off" : !connected ? "not_connected" : entry?.state === "error" ? "error" : "connected";
    const checkedAt = entry?.checkedAt ? new Date(entry.checkedAt) : null;
    return {
      account,
      label: SOCIAL_ACCOUNT_LABELS[account],
      state,
      name: connected ? (entry?.name ?? null) : null,
      checkedAt: checkedAt && !Number.isNaN(checkedAt.getTime()) ? checkedAt : null,
      error: state === "error" ? (entry?.error ?? "The last check failed.") : null,
      saved,
      needsFacebook: account === "instagram" && !credentials.facebook,
      choosing: !connected && Boolean(stored?.choices?.length),
    };
  });
}

/** The adapter's check, with any unexpected throw turned into a plain message (never the raw error, which may hold a token). */
async function verify(account: SocialAccount, credentials: SocialCredentials): Promise<SocialVerifyResult> {
  try {
    return await SOCIAL_ADAPTERS[account].verify(credentials);
  } catch (error) {
    logger.warn("Social account check failed unexpectedly", { account, errorName: error instanceof Error ? error.name : "unknown" });
    return { ok: false, error: "The check could not finish. Try again in a few minutes." };
  }
}

async function recordCheck(account: SocialAccount, result: SocialVerifyResult): Promise<void> {
  const checkedAt = new Date().toISOString();
  await setSocialAccountStatus(
    account,
    result.ok ? { state: "connected", name: result.name.slice(0, 120), checkedAt } : { state: "error", checkedAt, error: result.error },
  );
  await audit({ action: "social.account_tested", entityType: "social_account", metadata: { channel: account, ok: result.ok } });
}

/** Check an account with the values just saved and store the result (used after an OAuth login). */
export async function verifyAndRecordSocialAccount(account: SocialAccount, credentials: SocialCredentials): Promise<SocialVerifyResult> {
  const result = await verify(account, credentials);
  await recordCheck(account, result);
  return result;
}

/** OAuth accounts have their own switch (optional channels): nothing is checked or changed while it is off. */
async function assertAccountOn(account: SocialAccount): Promise<void> {
  if (isSocialOAuthAccount(account) && !(await isFeatureEnabled(SOCIAL_ACCOUNT_SWITCH[account]))) {
    throw new ActionError(`${SOCIAL_ACCOUNT_LABELS[account]} is switched off in Modules.`);
  }
}

/** Save the values (encrypted), then test them with the channel. The values stay saved when the test fails. */
export async function connectSocialAccount(ctx: StaffContext, input: SocialConnectInput): Promise<SocialVerifyResult> {
  assertCanConnect(ctx);
  await assertPostingOn();
  // The test uses the values just typed: settings reads are memoised per request, so they are not read back.
  const credentials = await loadSocialCredentials();
  if (input.account === "instagram" && !credentials.facebook) throw new ActionError("Connect the Facebook Page first: Instagram posts through it.");
  switch (input.account) {
    case "facebook":
      credentials.facebook = { pageId: input.pageId, pageToken: input.pageToken };
      await saveSocialCredentials("facebook", credentials.facebook, ctx.user.id);
      break;
    case "instagram":
      credentials.instagram = { igUserId: input.igUserId };
      await saveSocialCredentials("instagram", credentials.instagram, ctx.user.id);
      break;
    case "telegram":
      credentials.telegram = { botToken: input.botToken, channel: input.channel };
      await saveSocialCredentials("telegram", credentials.telegram, ctx.user.id);
      break;
    case "google":
      credentials.google = input.serviceAccountJson;
      await saveSocialCredentials("google", credentials.google, ctx.user.id);
      break;
  }
  await audit({ action: "social.account_connected", entityType: "social_account", metadata: { channel: input.account } });
  const result = await verify(input.account, credentials);
  await recordCheck(input.account, result);
  return result;
}

export async function testSocialAccount(ctx: StaffContext, account: SocialAccount): Promise<SocialVerifyResult> {
  assertCanConnect(ctx);
  await assertPostingOn();
  await assertAccountOn(account);
  const credentials = await loadSocialCredentials();
  if (!accountConnected(credentials, account)) {
    throw new ActionError(account === "instagram" && !credentials.facebook ? "Connect the Facebook Page first: Instagram posts through it." : `${SOCIAL_ACCOUNT_LABELS[account]} is not connected.`);
  }
  const result = await verify(account, credentials);
  await recordCheck(account, result);
  return result;
}

/**
 * Forget the saved values. Waiting posts of this account are skipped when their turn comes. For Google Business
 * Profile and LinkedIn the login is also withdrawn at the provider (best effort).
 */
export async function disconnectSocialAccount(ctx: StaffContext, account: SocialAccount): Promise<void> {
  assertCanConnect(ctx);
  if (isSocialOAuthAccount(account)) {
    const stored = await loadSocialOAuthStored(account);
    if (stored) await revokeSocialOAuthTokens(account, stored);
  }
  await clearSocialCredentials(account, ctx.user.id);
  await setSocialAccountStatus(account, { state: "not_connected", checkedAt: new Date().toISOString() });
  await audit({ action: "social.account_disconnected", entityType: "social_account", metadata: { channel: account } });
}
