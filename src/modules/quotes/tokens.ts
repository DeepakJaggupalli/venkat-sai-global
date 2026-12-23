import "server-only";

import { absoluteUrl, env } from "@/lib/env";
import { signTokenWith, verifyTokenWith } from "@/lib/signed-token";

import { linkCapAt } from "./rules";

/**
 * The employer's private quote link (/quote/<token>): the quote id signed with the app secret (HMAC, purpose-bound,
 * timing-safe: src/lib/signed-token), with the quote's `linkVersion` and an end quotes.link_days after the link was
 * issued. Deterministic for (quote, issued second, version, days), so "Copy link" gives the same link; "Share again" and
 * "Stop link" raise the version, so every older copy stops working. Tokens are bearer secrets: never log or audit them.
 */

export const QUOTE_TOKEN_PURPOSE = "employer-quote";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type QuoteTokenClaims = { quoteId: string; version: number; pastCap: boolean };

export function issueQuoteTokenWith(secret: string, quoteId: string, linkIssuedAt: Date, version: number, linkDays: number): string {
  return signTokenWith(secret, QUOTE_TOKEN_PURPOSE, quoteId, linkCapAt(linkIssuedAt, linkDays), version);
}

/**
 * The quote a token is for, or null (malformed, forged, another purpose). Checked without the time limit, so a genuine
 * link past its end still reads (with `pastCap`) and gets the "expired" notice instead of a 404.
 */
export function readQuoteTokenWith(secret: string, token: string | null | undefined, now: Date = new Date()): QuoteTokenClaims | null {
  const claims = verifyTokenWith(secret, token, QUOTE_TOKEN_PURPOSE, new Date(0));
  if (!claims || !UUID.test(claims.subject) || !Number.isInteger(claims.version) || claims.version < 1) return null;
  return { quoteId: claims.subject.toLowerCase(), version: claims.version, pastCap: claims.expiresAt.getTime() <= now.getTime() };
}

export function quoteLinkPath(token: string): string {
  return `/quote/${encodeURIComponent(token)}`;
}

export function quoteLink(quoteId: string, linkIssuedAt: Date, version: number, linkDays: number): { url: string; expiresAt: string } {
  const path = quoteLinkPath(issueQuoteTokenWith(env().SESSION_SECRET, quoteId, linkIssuedAt, version, linkDays));
  return { url: absoluteUrl(path), expiresAt: linkCapAt(linkIssuedAt, linkDays).toISOString() };
}

export function readQuoteToken(token: string | null | undefined, now: Date = new Date()): QuoteTokenClaims | null {
  return readQuoteTokenWith(env().SESSION_SECRET, token, now);
}
