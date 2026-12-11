import "server-only";

import { absoluteUrl, env } from "@/lib/env";
import { signTokenWith, verifyTokenWith } from "@/lib/signed-token";

import { FEED_PATH_PREFIX, feedCapAt } from "./rules";

/**
 * A staff member's calendar link (/api/v1/calendar/<token>.ics): the staff_calendar_feeds row id, signed with the app
 * secret (HMAC, purpose-bound, timing-safe: src/lib/signed-token), with the row's `linkVersion` and an end
 * FEED_LINK_DAYS after the link was made. The token is deterministic for (row, issued second, version), so the page
 * shows the same link every time and changing the kinds keeps it; New link and Stop link raise the version, so every
 * older copy stops working. The database decides the rest (stopped, account, permissions, switches). This mirrors
 * employer-shortlists/tokens.ts. Tokens are bearer secrets: never log, audit or notify them.
 */

export const FEED_TOKEN_PURPOSE = "office-calendar-feed";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type FeedTokenClaims = {
  feedId: string;
  version: number;
  capAt: Date;
  /** The token's own limit has passed: the link no longer works, whatever the database says. */
  pastCap: boolean;
};

/** Pure (tests, scripts): the token of a link made at `linkIssuedAt` with `version`. */
export function issueFeedTokenWith(secret: string, feedId: string, linkIssuedAt: Date, version: number): string {
  return signTokenWith(secret, FEED_TOKEN_PURPOSE, feedId, feedCapAt(linkIssuedAt), version);
}

/**
 * Pure: the link a token is for, or null (malformed, forged, another purpose, not a row id, version below 1). One
 * trailing ".ics" is accepted, because calendar apps are given the path with it. The signature is checked without the
 * time limit and `pastCap` reports it, as the shortlist links do; the route answers 404 either way.
 */
export function readFeedTokenWith(secret: string, raw: string | null | undefined, now: Date = new Date()): FeedTokenClaims | null {
  const token = raw?.endsWith(".ics") ? raw.slice(0, -4) : raw;
  const claims = verifyTokenWith(secret, token, FEED_TOKEN_PURPOSE, new Date(0));
  if (!claims || !UUID.test(claims.subject) || !Number.isInteger(claims.version) || claims.version < 1) return null;
  return { feedId: claims.subject.toLowerCase(), version: claims.version, capAt: claims.expiresAt, pastCap: claims.expiresAt.getTime() <= now.getTime() };
}

/** Path of a calendar link. */
export function feedPath(token: string): string {
  return `${FEED_PATH_PREFIX}${encodeURIComponent(token)}.ics`;
}

export function issueFeedToken(feedId: string, linkIssuedAt: Date, version: number): string {
  return issueFeedTokenWith(env().SESSION_SECRET, feedId, linkIssuedAt, version);
}

/** The https link (copy and paste) and the webcal link (opens the calendar app on a phone or a Mac). */
export function feedLinks(feedId: string, linkIssuedAt: Date, version: number): { url: string; webcalUrl: string } {
  const url = absoluteUrl(feedPath(issueFeedToken(feedId, linkIssuedAt, version)));
  return { url, webcalUrl: url.replace(/^https?:/, "webcal:") };
}

export function readFeedToken(raw: string | null | undefined, now: Date = new Date()): FeedTokenClaims | null {
  return readFeedTokenWith(env().SESSION_SECRET, raw, now);
}
