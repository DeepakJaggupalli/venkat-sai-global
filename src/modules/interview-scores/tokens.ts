import "server-only";

import { absoluteUrl, env } from "@/lib/env";
import { signTokenWith, verifyTokenWith } from "@/lib/signed-token";

import { linkCapAt } from "./rules";

/**
 * The employer interviewer's private link (/interview-scores/<token>): the sheet id, signed with the app secret (HMAC,
 * purpose-bound, timing-safe: src/lib/signed-token), with the sheet's `linkVersion` and an end LINK_MAX_DAYS after the
 * link was issued. The token is deterministic for (sheet, issued second, version), so "Copy link" gives the same link
 * every time; "Share again" and "Stop link" raise the version, so every older copy stops working. The database decides
 * the rest (expiresAt, status, the day and the switches). Tokens are bearer secrets: never log or audit them.
 */

export const SHEET_TOKEN_PURPOSE = "interview-scores";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SheetTokenClaims = {
  sheetId: string;
  version: number;
  capAt: Date;
  /** The token's own limit has passed: the link is expired, whatever the database says. */
  pastCap: boolean;
};

/** Pure (tests, scripts): the token for a sheet link issued at `linkIssuedAt` with `version`. */
export function issueSheetTokenWith(secret: string, sheetId: string, linkIssuedAt: Date, version: number): string {
  return signTokenWith(secret, SHEET_TOKEN_PURPOSE, sheetId, linkCapAt(linkIssuedAt), version);
}

/**
 * Pure: the sheet a token is for, or null (malformed, forged, another purpose, not a sheet id). The signature is checked
 * without the time limit, so a genuine link past its cap still reads (with `pastCap`): the interviewer then gets the
 * "expired" message instead of a 404, which stays for forged and unknown tokens.
 */
export function readSheetTokenWith(secret: string, token: string | null | undefined, now: Date = new Date()): SheetTokenClaims | null {
  const claims = verifyTokenWith(secret, token, SHEET_TOKEN_PURPOSE, new Date(0));
  if (!claims || !UUID.test(claims.subject) || !Number.isInteger(claims.version) || claims.version < 1) return null;
  return { sheetId: claims.subject.toLowerCase(), version: claims.version, capAt: claims.expiresAt, pastCap: claims.expiresAt.getTime() <= now.getTime() };
}

/** Path of the interviewer's list page for a token. */
export function sheetPath(token: string): string {
  return `/interview-scores/${encodeURIComponent(token)}`;
}

/** The relative path and the full URL of a link. */
export function sheetLink(sheetId: string, linkIssuedAt: Date, version: number): { path: string; url: string } {
  const path = sheetPath(issueSheetTokenWith(env().SESSION_SECRET, sheetId, linkIssuedAt, version));
  return { path, url: absoluteUrl(path) };
}

export function readSheetToken(token: string | null | undefined, now: Date = new Date()): SheetTokenClaims | null {
  return readSheetTokenWith(env().SESSION_SECRET, token, now);
}
