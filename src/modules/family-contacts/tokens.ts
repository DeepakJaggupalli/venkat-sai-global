import "server-only";

import { absoluteUrl } from "@/lib/env";
import { signToken, signTokenWith, verifyToken, verifyTokenWith } from "@/lib/signed-token";

/**
 * Private family links (/family/<token>): the family contact id + an expiry `keepDays` ahead (Settings, Recruitment:
 * family_contacts.keep_days), HMAC-signed with the app secret and bound to this purpose (src/lib/signed-token,
 * timing-safe). A link only works while its contact row exists: removing the contact, or the retention clean-up,
 * makes every link of that person stop working at once. Links are bearer secrets: never log or store them.
 */

export const FAMILY_LINK_PURPOSE = "family-contact";
const DAY_SECONDS = 24 * 3600;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type FamilyTokenClaims = { contactId: string; expiresAt: Date };

function toClaims(claims: { subject: string; expiresAt: Date } | null): FamilyTokenClaims | null {
  if (!claims || !UUID.test(claims.subject)) return null;
  return { contactId: claims.subject.toLowerCase(), expiresAt: claims.expiresAt };
}

/** Pure (tests, scripts): a link token for a contact, valid `keepDays` from `now`. */
export function signFamilyTokenWith(secret: string, contactId: string, keepDays: number, now: Date = new Date()): { token: string; expiresAt: Date } {
  const expiresAt = new Date(now.getTime() + keepDays * DAY_SECONDS * 1000);
  return { token: signTokenWith(secret, FAMILY_LINK_PURPOSE, contactId, expiresAt), expiresAt: new Date(Math.floor(expiresAt.getTime() / 1000) * 1000) };
}

/** Pure: the contact a token is for, or null (malformed, forged, another purpose, expired, not a contact id). */
export function readFamilyTokenWith(secret: string, token: string | null | undefined, now: Date = new Date()): FamilyTokenClaims | null {
  return toClaims(verifyTokenWith(secret, token, FAMILY_LINK_PURPOSE, now));
}

/** Path of the family page for a token. */
export function familyPath(token: string): string {
  return `/family/${encodeURIComponent(token)}`;
}

/** A fresh link for a contact (signed with the app secret), valid for `keepDays`. */
export function issueFamilyLink(contactId: string, keepDays: number): { token: string; path: string; url: string; expiresAt: Date } {
  const { token, expiresAt } = signToken(FAMILY_LINK_PURPOSE, contactId, keepDays * DAY_SECONDS);
  const path = familyPath(token);
  return { token, path, url: absoluteUrl(path), expiresAt };
}

/** The contact a token is for, or null. The caller still checks that the contact exists. */
export function readFamilyToken(token: string | null | undefined): FamilyTokenClaims | null {
  return toClaims(verifyToken(token, FAMILY_LINK_PURPOSE));
}
