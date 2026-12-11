import { describe, expect, it } from "vitest";

import { signTokenWith } from "@/lib/signed-token";

import { LINK_DAYS } from "./rules";
import { DOCUMENT_REQUEST_LINK_PURPOSE, LINK_SIGNATURE_DAYS, linkSignatureEnd, readDocumentRequestTokenWith, signDocumentRequestTokenWith } from "./tokens";

const SECRET = "test-secret-0123456789abcdef0123456789abcdef";
const REQUEST = "6f1c2b9e-1d1e-4c1a-9a55-2a8a0b2b7c11";
const DAY = 24 * 3600 * 1000;

describe("document request links", () => {
  const now = new Date("2026-12-11T10:00:00Z");
  const expiresAt = new Date(now.getTime() + 14 * DAY);

  it("round-trips the request id, the version and the end", () => {
    expect(DOCUMENT_REQUEST_LINK_PURPOSE).toBe("document-request");
    const token = signDocumentRequestTokenWith(SECRET, REQUEST, 3, expiresAt);
    expect(readDocumentRequestTokenWith(SECRET, token, now)).toEqual({ requestId: REQUEST, version: 3, expiresAt });
    expect(readDocumentRequestTokenWith(SECRET, signDocumentRequestTokenWith(SECRET, REQUEST, 1, expiresAt), now)?.version).toBe(1);
    expect(readDocumentRequestTokenWith(SECRET, signDocumentRequestTokenWith(SECRET, REQUEST.toUpperCase(), 1, expiresAt), now)?.requestId).toBe(REQUEST);
  });

  it("stops working at the end of its signature", () => {
    const token = signDocumentRequestTokenWith(SECRET, REQUEST, 1, expiresAt);
    expect(readDocumentRequestTokenWith(SECRET, token, new Date(expiresAt.getTime() - 1000))).not.toBeNull();
    expect(readDocumentRequestTokenWith(SECRET, token, expiresAt)).toBeNull();
  });

  it("signs a link for much longer than any request lasts, so the request row alone decides when it stops", () => {
    const end = linkSignatureEnd(now);
    expect(end.getTime() - now.getTime()).toBe(LINK_SIGNATURE_DAYS * DAY);
    // Adding documents can move a request's end to link_days (at most LINK_DAYS.max) after a later day, with no new link.
    expect(LINK_SIGNATURE_DAYS).toBeGreaterThan(4 * LINK_DAYS.max);
    const token = signDocumentRequestTokenWith(SECRET, REQUEST, 1, end);
    expect(readDocumentRequestTokenWith(SECRET, token, new Date(now.getTime() + 3 * LINK_DAYS.max * DAY))?.version).toBe(1);
  });

  it("rejects other purposes, other secrets, tampering, non-request subjects and garbage", () => {
    for (const purpose of ["family-contact", "employer-shortlist", "cv-document-upload"]) {
      expect(readDocumentRequestTokenWith(SECRET, signTokenWith(SECRET, purpose, REQUEST, expiresAt), now), purpose).toBeNull();
    }
    const token = signDocumentRequestTokenWith(SECRET, REQUEST, 2, expiresAt);
    expect(readDocumentRequestTokenWith("another-secret-0123456789abcdef0123456789", token, now)).toBeNull();
    const [, signature] = token.split(".") as [string, string];
    const forged = Buffer.from(JSON.stringify({ s: REQUEST, e: Math.floor(expiresAt.getTime() / 1000), v: 9 })).toString("base64url");
    expect(readDocumentRequestTokenWith(SECRET, `${forged}.${signature}`, now)).toBeNull();
    expect(readDocumentRequestTokenWith(SECRET, signTokenWith(SECRET, DOCUMENT_REQUEST_LINK_PURPOSE, "VSG-DRQ-000123", expiresAt), now)).toBeNull();
    for (const bad of [null, undefined, "", "abc", "a.b.c", `${"x".repeat(600)}.y`]) expect(readDocumentRequestTokenWith(SECRET, bad, now)).toBeNull();
  });
});
