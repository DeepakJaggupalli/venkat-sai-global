import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { platformSettings } from "@/db/schema";
import { encryptField, tryDecryptField } from "@/lib/crypto";
import { logger } from "@/lib/logger";
import { getSetting, getSettings, setSetting } from "@/modules/settings";

import { SOCIAL_ACCOUNTS, SOCIAL_CREDENTIALS_SETTING, type SocialAccount, type SocialOAuthAccount } from "./rules";
import type {
  FacebookCredentials,
  GoogleBusinessCredentials,
  GoogleBusinessTarget,
  GoogleCredentials,
  InstagramCredentials,
  LinkedInCredentials,
  LinkedInTarget,
  SocialCredentials,
  SocialOAuthApp,
  SocialOAuthTokens,
  TelegramCredentials,
} from "./types";

/**
 * Account secrets of Post everywhere: each account is one encrypted setting (encryptField of JSON, "" = not connected)
 * in the group "Social account secrets", which the generic settings form refuses. Values never leave the server: no
 * logging, no audit metadata, nothing returned to the browser.
 *
 * OAuth accounts (Google Business Profile, LinkedIn Page) store, in the same encrypted setting, the app (client id and
 * secret), then the tokens of the owner's login, then the chosen location or Page (with the list of choices while the
 * login manages several). They count as connected only with all three. Never a password.
 */

type AccountCredentials = {
  facebook: FacebookCredentials;
  instagram: InstagramCredentials;
  telegram: TelegramCredentials;
  google: GoogleCredentials;
  google_business: GoogleBusinessCredentials;
  linkedin: LinkedInCredentials;
};

export type SocialOAuthTargets = { google_business: GoogleBusinessTarget; linkedin: LinkedInTarget };

/** What an OAuth account stores: the app, the tokens after the login, the chosen target, the choices while picking. */
export type SocialOAuthStored<A extends SocialOAuthAccount> = SocialOAuthApp &
  Partial<SocialOAuthTokens> &
  Partial<SocialOAuthTargets[A]> & { choices?: SocialOAuthTargets[A][] };

type OAuthSettingKey = (typeof SOCIAL_CREDENTIALS_SETTING)[SocialOAuthAccount];

/** Most locations or Pages kept for the chooser. */
const MAX_CHOICES = 50;

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function parse(account: SocialAccount, payload: string): Record<string, unknown> | null {
  const json = tryDecryptField(payload);
  if (!json) {
    if (payload) logger.warn("Social account credentials could not be decrypted", { account });
    return null;
  }
  try {
    const value: unknown = JSON.parse(json);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function googleTarget(raw: Record<string, unknown>): GoogleBusinessTarget | null {
  const accountId = str(raw.accountId);
  const locationId = str(raw.locationId);
  return accountId && locationId && /^\d+$/.test(accountId) && /^\d+$/.test(locationId) ? { accountId, locationId, name: str(raw.name) ?? "" } : null;
}

function linkedinTarget(raw: Record<string, unknown>): LinkedInTarget | null {
  const organizationUrn = str(raw.organizationUrn);
  return organizationUrn && /^urn:li:organization:\d+$/.test(organizationUrn) ? { organizationUrn, name: str(raw.name) ?? "" } : null;
}

function targetOf<A extends SocialOAuthAccount>(account: A, raw: Record<string, unknown>): SocialOAuthTargets[A] | null {
  return (account === "google_business" ? googleTarget(raw) : linkedinTarget(raw)) as SocialOAuthTargets[A] | null;
}

/** The stored state of an OAuth account; null when no app is saved. */
function decodeOAuth<A extends SocialOAuthAccount>(account: A, raw: Record<string, unknown> | null): SocialOAuthStored<A> | null {
  if (!raw) return null;
  const clientId = str(raw.clientId);
  const clientSecret = str(raw.clientSecret);
  if (!clientId || !clientSecret) return null;
  const accessToken = str(raw.accessToken);
  const expiresAt = num(raw.expiresAt);
  const refreshToken = str(raw.refreshToken);
  const refreshExpiresAt = num(raw.refreshExpiresAt);
  const target = targetOf(account, raw);
  const choices = Array.isArray(raw.choices)
    ? raw.choices
        .flatMap((c: unknown) => {
          const t = c && typeof c === "object" ? targetOf(account, c as Record<string, unknown>) : null;
          return t ? [t] : [];
        })
        .slice(0, MAX_CHOICES)
    : [];
  return {
    clientId,
    clientSecret,
    ...(accessToken && expiresAt ? { accessToken, expiresAt } : {}),
    ...(refreshToken ? { refreshToken } : {}),
    ...(refreshExpiresAt ? { refreshExpiresAt } : {}),
    ...(target ?? {}),
    ...(choices.length ? { choices } : {}),
  } as SocialOAuthStored<A>;
}

/** Connected = app, tokens and the chosen location or Page. */
function connectedOAuth<A extends SocialOAuthAccount>(account: A, stored: SocialOAuthStored<A> | null): AccountCredentials[A] | null {
  if (!stored?.accessToken || !stored.expiresAt) return null;
  const target = targetOf(account, stored as Record<string, unknown>);
  if (!target) return null;
  const { clientId, clientSecret, accessToken, expiresAt, refreshToken, refreshExpiresAt } = stored;
  return {
    clientId,
    clientSecret,
    accessToken,
    expiresAt,
    ...(refreshToken ? { refreshToken } : {}),
    ...(refreshExpiresAt ? { refreshExpiresAt } : {}),
    ...target,
  } as AccountCredentials[A];
}

/** Decrypt and shape-check one account; anything unreadable counts as not connected. */
function decode<A extends SocialAccount>(account: A, payload: string): AccountCredentials[A] | null {
  const raw = parse(account, payload);
  if (!raw) return null;
  switch (account) {
    case "facebook": {
      const pageId = str(raw.pageId);
      const pageToken = str(raw.pageToken);
      return (pageId && pageToken ? { pageId, pageToken, pageName: str(raw.pageName) ?? undefined } : null) as AccountCredentials[A] | null;
    }
    case "instagram": {
      const igUserId = str(raw.igUserId);
      return (igUserId ? { igUserId, username: str(raw.username) ?? undefined } : null) as AccountCredentials[A] | null;
    }
    case "telegram": {
      const botToken = str(raw.botToken);
      const channel = str(raw.channel);
      return (botToken && channel ? { botToken, channel, channelTitle: str(raw.channelTitle) ?? undefined } : null) as AccountCredentials[A] | null;
    }
    case "google": {
      const clientEmail = str(raw.clientEmail);
      const privateKey = str(raw.privateKey);
      return (clientEmail && privateKey ? { clientEmail, privateKey, tokenUri: str(raw.tokenUri) ?? undefined } : null) as AccountCredentials[A] | null;
    }
    case "google_business":
      return connectedOAuth("google_business", decodeOAuth("google_business", raw)) as AccountCredentials[A] | null;
    case "linkedin":
      return connectedOAuth("linkedin", decodeOAuth("linkedin", raw)) as AccountCredentials[A] | null;
  }
  return null;
}

/** Every account's decrypted credentials (server only; pass them to SOCIAL_ADAPTERS, never anywhere else). */
export async function loadSocialCredentials(): Promise<SocialCredentials> {
  const values = await getSettings(SOCIAL_ACCOUNTS.map((account) => SOCIAL_CREDENTIALS_SETTING[account]));
  return {
    facebook: decode("facebook", values[SOCIAL_CREDENTIALS_SETTING.facebook]),
    instagram: decode("instagram", values[SOCIAL_CREDENTIALS_SETTING.instagram]),
    telegram: decode("telegram", values[SOCIAL_CREDENTIALS_SETTING.telegram]),
    google: decode("google", values[SOCIAL_CREDENTIALS_SETTING.google]),
    google_business: decode("google_business", values[SOCIAL_CREDENTIALS_SETTING.google_business]),
    linkedin: decode("linkedin", values[SOCIAL_CREDENTIALS_SETTING.linkedin]),
  };
}

/** Instagram posts with the Facebook Page token, so it counts as connected only together with Facebook. */
export function accountConnected(credentials: SocialCredentials, account: SocialAccount): boolean {
  if (account === "instagram") return Boolean(credentials.instagram && credentials.facebook);
  return Boolean(credentials[account]);
}

/** The whole stored state of an OAuth account (app, tokens, target, choices), or null when no app is saved. */
export async function loadSocialOAuthStored<A extends SocialOAuthAccount>(account: A): Promise<SocialOAuthStored<A> | null> {
  const key: OAuthSettingKey = SOCIAL_CREDENTIALS_SETTING[account];
  return decodeOAuth(account, parse(account, await getSetting(key)));
}

export async function saveSocialOAuthStored<A extends SocialOAuthAccount>(account: A, value: SocialOAuthStored<A>, updatedByUserId: string | null): Promise<void> {
  const key: OAuthSettingKey = SOCIAL_CREDENTIALS_SETTING[account];
  await setSetting(key, encryptField(JSON.stringify(value)), updatedByUserId);
}

/**
 * Save tokens refreshed while posting or testing. Reads the stored value fresh (not the per-request settings memo) and
 * writes only while the same app and target are still saved, so a disconnect or a new login made meanwhile is never
 * undone.
 */
export async function saveRefreshedSocialTokens(account: SocialOAuthAccount, credentials: GoogleBusinessCredentials | LinkedInCredentials): Promise<void> {
  const key: OAuthSettingKey = SOCIAL_CREDENTIALS_SETTING[account];
  const [row] = await db.select({ value: platformSettings.value }).from(platformSettings).where(eq(platformSettings.key, key)).limit(1);
  const current = connectedOAuth(account, decodeOAuth(account, typeof row?.value === "string" ? parse(account, row.value) : null));
  if (!current || current.clientId !== credentials.clientId) return;
  const sameTarget =
    account === "google_business"
      ? (current as GoogleBusinessCredentials).locationId === (credentials as GoogleBusinessCredentials).locationId
      : (current as LinkedInCredentials).organizationUrn === (credentials as LinkedInCredentials).organizationUrn;
  if (!sameTarget) return;
  await setSetting(key, encryptField(JSON.stringify(credentials)), null);
}

export async function saveSocialCredentials<A extends SocialAccount>(account: A, value: AccountCredentials[A], updatedByUserId: string | null): Promise<void> {
  const key: (typeof SOCIAL_CREDENTIALS_SETTING)[SocialAccount] = SOCIAL_CREDENTIALS_SETTING[account];
  await setSetting(key, encryptField(JSON.stringify(value)), updatedByUserId);
}

export async function clearSocialCredentials(account: SocialAccount, updatedByUserId: string): Promise<void> {
  await setSetting(SOCIAL_CREDENTIALS_SETTING[account], "", updatedByUserId);
}
