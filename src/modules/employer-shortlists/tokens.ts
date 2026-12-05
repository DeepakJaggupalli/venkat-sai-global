import "server-only";

import { absoluteUrl, env } from "@/lib/env";
import { signTokenWith, verifyTokenWith } from "@/lib/signed-token";

import { linkCapAt } from "./rules";

/**
 * The employer's private link (/shortlist/<token>): the shortlist id, signed with the app secret (HMAC, purpose-bound,
 * timing-safe: src/lib/signed-token), with the shortlist's `linkVersion` and an end LINK_MAX_DAYS after the link was
 * issued. The token is deterministic for (shortlist, issued second, version), so "Copy link" gives the same link every
 * time; "Share again" and "Stop link" raise the version, so every older copy stops working. The database decides the
 * rest (expiresAt, status, the requirement and the switch). Tokens are bearer secrets: never log or audit them.
 */

export const SHORTLIST_TOKEN_PURPOSE = "employer-shortlist";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ShortlistTokenClaims = {
  shortlistId: string;
  version: number;
  capAt: Date;
  /** The token's own limit has passed: the link is expired, whatever the database says. */
  pastCap: boolean;
};

/** Pure (tests, scripts): the token for a shortlist link issued at `linkIssuedAt` with `version`. */
export function issueShortlistTokenWith(secret: string, shortlistId: string, linkIssuedAt: Date, version: number): string {
  return signTokenWith(secret, SHORTLIST_TOKEN_PURPOSE, shortlistId, linkCapAt(linkIssuedAt), version);
}

/**
 * Pure: the shortlist a token is for, or null (malformed, forged, another purpose, not a shortlist id). The signature is
 * checked without the time limit, so a genuine link past its cap still reads (with `pastCap`): the employer then gets
 * the "expired" message instead of a 404, which stays for forged and unknown tokens.
 */
export function readShortlistTokenWith(secret: string, token: string | null | undefined, now: Date = new Date()): ShortlistTokenClaims | null {
  const claims = verifyTokenWith(secret, token, SHORTLIST_TOKEN_PURPOSE, new Date(0));
  if (!claims || !UUID.test(claims.subject) || !Number.isInteger(claims.version) || claims.version < 1) return null;
  return { shortlistId: claims.subject.toLowerCase(), version: claims.version, capAt: claims.expiresAt, pastCap: claims.expiresAt.getTime() <= now.getTime() };
}

/** Path of the employer's page for a token. */
export function shortlistPath(token: string): string {
  return `/shortlist/${encodeURIComponent(token)}`;
}

export function issueShortlistToken(shortlistId: string, linkIssuedAt: Date, version: number): string {
  return issueShortlistTokenWith(env().SESSION_SECRET, shortlistId, linkIssuedAt, version);
}

/** The relative path (notifications make it absolute) and the full URL of a link. */
export function shortlistLink(shortlistId: string, linkIssuedAt: Date, version: number): { path: string; url: string } {
  const path = shortlistPath(issueShortlistToken(shortlistId, linkIssuedAt, version));
  return { path, url: absoluteUrl(path) };
}

export function readShortlistToken(token: string | null | undefined, now: Date = new Date()): ShortlistTokenClaims | null {
  return readShortlistTokenWith(env().SESSION_SECRET, token, now);
}
