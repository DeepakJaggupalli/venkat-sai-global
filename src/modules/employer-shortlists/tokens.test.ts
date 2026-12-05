import { describe, expect, it } from "vitest";

import { signTokenWith } from "@/lib/signed-token";

import { LINK_MAX_DAYS } from "./constants";
import { issueShortlistTokenWith, readShortlistTokenWith, SHORTLIST_TOKEN_PURPOSE, shortlistPath } from "./tokens";

const SECRET = "test-secret-for-shortlist-links-0123456789";
const OTHER_SECRET = "another-secret-for-shortlist-links-987654";
const ID = "0f9d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d30";
const ISSUED = new Date("2026-12-01T10:00:00.000Z");
const DAY = 24 * 3600 * 1000;
const at = (days: number) => new Date(ISSUED.getTime() + days * DAY);

describe("shortlist tokens", () => {
  it("gives the same token for the same link, so Copy link always copies the same URL", () => {
    const a = issueShortlistTokenWith(SECRET, ID, ISSUED, 3);
    expect(issueShortlistTokenWith(SECRET, ID, ISSUED, 3)).toBe(a);
    expect(issueShortlistTokenWith(SECRET, ID, ISSUED, 4)).not.toBe(a);
    expect(issueShortlistTokenWith(SECRET, ID, at(1), 3)).not.toBe(a);
  });

  it("reads the shortlist, its version and the 90-day cap", () => {
    const claims = readShortlistTokenWith(SECRET, issueShortlistTokenWith(SECRET, ID, ISSUED, 2), at(10));
    expect(claims).toEqual({ shortlistId: ID, version: 2, capAt: at(LINK_MAX_DAYS), pastCap: false });
    // Version 1 has no explicit version in the payload; it still reads as 1.
    expect(readShortlistTokenWith(SECRET, issueShortlistTokenWith(SECRET, ID, ISSUED, 1), at(1))?.version).toBe(1);
  });

  it("leaves the version check to the caller (the database holds the current version)", () => {
    const claims = readShortlistTokenWith(SECRET, issueShortlistTokenWith(SECRET, ID, ISSUED, 1), at(1));
    const currentVersion = 2;
    expect(claims?.version === currentVersion).toBe(false);
  });

  it("refuses another purpose, another secret and tampering", () => {
    const token = issueShortlistTokenWith(SECRET, ID, ISSUED, 1);
    expect(readShortlistTokenWith(SECRET, signTokenWith(SECRET, "skill-videos", ID, at(30)), at(1))).toBeNull();
    expect(readShortlistTokenWith(OTHER_SECRET, token, at(1))).toBeNull();

    const [body, signature] = token.split(".") as [string, string];
    const forgedBody = Buffer.from(JSON.stringify({ s: ID, e: Math.floor(at(400).getTime() / 1000) })).toString("base64url");
    expect(readShortlistTokenWith(SECRET, `${forgedBody}.${signature}`, at(1))).toBeNull();
    expect(readShortlistTokenWith(SECRET, `${body}.${signature.slice(0, -2)}xx`, at(1))).toBeNull();
    expect(readShortlistTokenWith(SECRET, `${body}.`, at(1))).toBeNull();
    expect(readShortlistTokenWith(SECRET, "", at(1))).toBeNull();
    expect(readShortlistTokenWith(SECRET, null, at(1))).toBeNull();
  });

  it("still reads a genuine token past its cap, marked pastCap (the page says expired, not 404)", () => {
    const token = issueShortlistTokenWith(SECRET, ID, ISSUED, 1);
    expect(readShortlistTokenWith(SECRET, token, at(LINK_MAX_DAYS - 1))?.pastCap).toBe(false);
    expect(readShortlistTokenWith(SECRET, token, at(LINK_MAX_DAYS))).toMatchObject({ shortlistId: ID, version: 1, pastCap: true });
    expect(readShortlistTokenWith(SECRET, token, at(400))?.pastCap).toBe(true);
    // A forged token past its cap is still refused.
    expect(readShortlistTokenWith(OTHER_SECRET, token, at(400))).toBeNull();
  });

  it("refuses a subject that is not a shortlist id and versions below 1", () => {
    expect(readShortlistTokenWith(SECRET, signTokenWith(SECRET, SHORTLIST_TOKEN_PURPOSE, "not-a-uuid", at(30)), at(1))).toBeNull();
    expect(readShortlistTokenWith(SECRET, signTokenWith(SECRET, SHORTLIST_TOKEN_PURPOSE, ID, at(30), 0), at(1))).toBeNull();
    expect(readShortlistTokenWith(SECRET, signTokenWith(SECRET, SHORTLIST_TOKEN_PURPOSE, ID.toUpperCase(), at(30), 1), at(1))?.shortlistId).toBe(ID);
  });

  it("refuses an oversized token before checking the signature", () => {
    expect(readShortlistTokenWith(SECRET, `${"a".repeat(600)}.b`, at(1))).toBeNull();
  });

  it("builds the page path with the token encoded", () => {
    const token = issueShortlistTokenWith(SECRET, ID, ISSUED, 1);
    expect(shortlistPath(token)).toBe(`/shortlist/${token}`);
    expect(shortlistPath("a/b")).toBe("/shortlist/a%2Fb");
  });
});
