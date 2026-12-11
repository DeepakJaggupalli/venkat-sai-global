import "server-only";

import { absoluteUrl, env } from "@/lib/env";
import { signTokenWith, verifyTokenWith } from "@/lib/signed-token";

import { personLinkPath } from "./rules";

/**
 * The person's private link (/documents/<token>): the request id and the request's linkVersion, HMAC-signed with the
 * app secret and bound to this purpose (src/lib/signed-token). The request ROW decides when the link works: open,
 * before its expiresAt and on the same version, so "Stop link" and "New link" take effect at once, and adding
 * documents (which moves expiresAt later) also keeps links already sent working for longer. Nothing is stored; links
 * are bearer secrets and are never logged or put in audit metadata.
 */

export const DOCUMENT_REQUEST_LINK_PURPOSE = "document-request";
/**
 * How long a link's signature lasts, counted from when the link is made. It must outlive the request's own end, which
 * moves when staff add documents, so it is not that end. A long signature never revives an old link: a request that
 * leaves "open" only opens again through "New link", which raises the version.
 */
export const LINK_SIGNATURE_DAYS = 365;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `expiresAt` is the end of the signature, not of the link: the request row has the real end. */
export type DocumentRequestTokenClaims = { requestId: string; version: number; expiresAt: Date };

/** Pure: when the signature of a link made at `now` ends. */
export function linkSignatureEnd(now: Date): Date {
  return new Date(now.getTime() + LINK_SIGNATURE_DAYS * 24 * 3600 * 1000);
}

/** Pure (tests, scripts): a token for a request version whose signature ends at `signatureEnd`. */
export function signDocumentRequestTokenWith(secret: string, requestId: string, version: number, signatureEnd: Date): string {
  return signTokenWith(secret, DOCUMENT_REQUEST_LINK_PURPOSE, requestId, signatureEnd, version);
}

/** Pure: the claims of a token, or null (malformed, forged, another purpose, signature ended, not a request id). */
export function readDocumentRequestTokenWith(secret: string, token: string | null | undefined, now: Date = new Date()): DocumentRequestTokenClaims | null {
  const claims = verifyTokenWith(secret, token, DOCUMENT_REQUEST_LINK_PURPOSE, now);
  if (!claims || !UUID.test(claims.subject)) return null;
  return { requestId: claims.subject.toLowerCase(), version: claims.version, expiresAt: claims.expiresAt };
}

/** The token of a request version as it is sent to the person (signed now, see LINK_SIGNATURE_DAYS). */
export function documentRequestToken(requestId: string, version: number, now: Date = new Date()): string {
  return signDocumentRequestTokenWith(env().SESSION_SECRET, requestId, version, linkSignatureEnd(now));
}

/** The claims of a token signed with the app secret, or null. The caller still checks the row (status, end, version). */
export function readDocumentRequestToken(token: string | null | undefined, now: Date = new Date()): DocumentRequestTokenClaims | null {
  return readDocumentRequestTokenWith(env().SESSION_SECRET, token, now);
}

/** The full URL of the person's page for a request version. */
export function documentRequestUrl(requestId: string, version: number, now: Date = new Date()): string {
  return absoluteUrl(personLinkPath(documentRequestToken(requestId, version, now)));
}
