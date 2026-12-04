import { describe, expect, it } from "vitest";

import { signTokenWith } from "@/lib/signed-token";

import { FAMILY_LINK_PURPOSE, familyPath, readFamilyTokenWith, signFamilyTokenWith } from "./tokens";

const SECRET = "test-secret-0123456789abcdef0123456789abcdef";
const CONTACT = "6f1c2b9e-1d1e-4c1a-9a55-2a8a0b2b7c11";
const DAY = 24 * 3600 * 1000;

describe("family links", () => {
  const now = new Date("2026-12-04T10:00:00Z");

  it("round-trips the contact id and lives keepDays", () => {
    const { token, expiresAt } = signFamilyTokenWith(SECRET, CONTACT, 730, now);
    expect(FAMILY_LINK_PURPOSE).toBe("family-contact");
    expect(expiresAt.getTime()).toBe(now.getTime() + 730 * DAY);
    expect(readFamilyTokenWith(SECRET, token, now)).toEqual({ contactId: CONTACT, expiresAt });
    expect(signFamilyTokenWith(SECRET, CONTACT, 90, now).expiresAt.getTime()).toBe(now.getTime() + 90 * DAY);
    const upper = signFamilyTokenWith(SECRET, CONTACT.toUpperCase(), 730, now).token;
    expect(readFamilyTokenWith(SECRET, upper, now)?.contactId).toBe(CONTACT);
  });

  it("stops working at the expiry", () => {
    const { token, expiresAt } = signFamilyTokenWith(SECRET, CONTACT, 90, now);
    expect(readFamilyTokenWith(SECRET, token, new Date(expiresAt.getTime() - 1000))).not.toBeNull();
    expect(readFamilyTokenWith(SECRET, token, expiresAt)).toBeNull();
  });

  it("rejects other purposes, other secrets, tampering, non-contact subjects and garbage", () => {
    const expiresAt = new Date(now.getTime() + DAY);
    for (const purpose of ["skill-videos", "worker_review", "worker-review", "checkin"]) {
      expect(readFamilyTokenWith(SECRET, signTokenWith(SECRET, purpose, CONTACT, expiresAt), now), purpose).toBeNull();
    }
    const { token } = signFamilyTokenWith(SECRET, CONTACT, 90, now);
    expect(readFamilyTokenWith("another-secret-0123456789abcdef0123456789", token, now)).toBeNull();
    const [, signature] = token.split(".") as [string, string];
    const otherBody = Buffer.from(JSON.stringify({ s: "0b9e3c1a-6f1d-4c55-9a1e-2f9a0c3b7d11", e: Math.floor(expiresAt.getTime() / 1000) })).toString("base64url");
    expect(readFamilyTokenWith(SECRET, `${otherBody}.${signature}`, now)).toBeNull();
    expect(readFamilyTokenWith(SECRET, signTokenWith(SECRET, FAMILY_LINK_PURPOSE, "VSG-CV-000123", expiresAt), now)).toBeNull();
    for (const bad of [null, undefined, "", "abc", "a.b.c", "x".repeat(600)]) expect(readFamilyTokenWith(SECRET, bad, now)).toBeNull();
  });

  it("builds the page path", () => {
    expect(familyPath("abc.DEF-_")).toBe("/family/abc.DEF-_");
  });
});
