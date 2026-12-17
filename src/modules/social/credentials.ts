import "server-only";

import { encryptField, tryDecryptField } from "@/lib/crypto";
import { logger } from "@/lib/logger";
import { getSettings, setSetting } from "@/modules/settings";

import { SOCIAL_ACCOUNTS, SOCIAL_CREDENTIALS_SETTING, type SocialAccount } from "./rules";
import type { FacebookCredentials, GoogleCredentials, InstagramCredentials, SocialCredentials, TelegramCredentials } from "./types";

/**
 * Account secrets of Post everywhere: each account is one encrypted setting (encryptField of JSON, "" = not connected)
 * in the group "Social account secrets", which the generic settings form refuses. Values never leave the server: no
 * logging, no audit metadata, nothing returned to the browser.
 */

type AccountCredentials = {
  facebook: FacebookCredentials;
  instagram: InstagramCredentials;
  telegram: TelegramCredentials;
  google: GoogleCredentials;
};

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

/** Decrypt and shape-check one account; anything unreadable counts as not connected. */
function decode<A extends SocialAccount>(account: A, payload: string): AccountCredentials[A] | null {
  const json = tryDecryptField(payload);
  if (!json) {
    if (payload) logger.warn("Social account credentials could not be decrypted", { account });
    return null;
  }
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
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
  };
}

/** Instagram posts with the Facebook Page token, so it counts as connected only together with Facebook. */
export function accountConnected(credentials: SocialCredentials, account: SocialAccount): boolean {
  if (account === "instagram") return Boolean(credentials.instagram && credentials.facebook);
  return Boolean(credentials[account]);
}

export async function saveSocialCredentials<A extends SocialAccount>(account: A, value: AccountCredentials[A], updatedByUserId: string): Promise<void> {
  const key: (typeof SOCIAL_CREDENTIALS_SETTING)[SocialAccount] = SOCIAL_CREDENTIALS_SETTING[account];
  await setSetting(key, encryptField(JSON.stringify(value)), updatedByUserId);
}

export async function clearSocialCredentials(account: SocialAccount, updatedByUserId: string): Promise<void> {
  await setSetting(SOCIAL_CREDENTIALS_SETTING[account], "", updatedByUserId);
}
