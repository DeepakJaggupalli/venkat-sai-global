import "server-only";

import { absoluteUrl, env } from "@/lib/env";
import { signTokenWith, verifyTokenWith } from "@/lib/signed-token";

import { SIGNUP_LINK_DAYS } from "./labels";

/**
 * The students' sign-up link of a campus drive (/drive/<token>): the drive id, signed with the app secret (HMAC,
 * purpose-bound, timing-safe: src/lib/signed-token), with the version stored in campus_drive_links and an end
 * SIGNUP_LINK_DAYS after the link was made. The token is deterministic for (drive, made second, version), so "Copy
 * link" gives the same link every time; "Stop link" and "Make a new link" raise the version, so every older copy stops
 * working. The database decides the rest (switch, drive status, deadline, sign-ups open). Never log or audit tokens.
 */

export const SIGNUP_TOKEN_PURPOSE = "campus-drive-signup";
const DAY_MS = 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SignupTokenClaims = { driveId: string; version: number };

export function signupLinkEnds(linkIssuedAt: Date): Date {
  return new Date(Math.floor(linkIssuedAt.getTime() / 1000) * 1000 + SIGNUP_LINK_DAYS * DAY_MS);
}

/** Pure (scripts): the token of a link made at `linkIssuedAt` with `version`. */
export function signupTokenWith(secret: string, driveId: string, linkIssuedAt: Date, version: number): string {
  return signTokenWith(secret, SIGNUP_TOKEN_PURPOSE, driveId, signupLinkEnds(linkIssuedAt), version);
}

/** Pure: the drive a live token is for, or null (malformed, forged, another purpose, expired, not a drive id). */
export function readSignupTokenWith(secret: string, token: string | null | undefined, now: Date = new Date()): SignupTokenClaims | null {
  const claims = verifyTokenWith(secret, token, SIGNUP_TOKEN_PURPOSE, now);
  if (!claims || !UUID.test(claims.subject) || !Number.isInteger(claims.version) || claims.version < 1) return null;
  return { driveId: claims.subject.toLowerCase(), version: claims.version };
}

export function signupPath(token: string): string {
  return `/drive/${encodeURIComponent(token)}`;
}

/** The relative path and the full URL of a drive's link. */
export function signupLink(driveId: string, linkIssuedAt: Date, version: number): { path: string; url: string; endsAt: Date } {
  const path = signupPath(signupTokenWith(env().SESSION_SECRET, driveId, linkIssuedAt, version));
  return { path, url: absoluteUrl(path), endsAt: signupLinkEnds(linkIssuedAt) };
}

export function readSignupToken(token: string | null | undefined, now: Date = new Date()): SignupTokenClaims | null {
  return readSignupTokenWith(env().SESSION_SECRET, token, now);
}
