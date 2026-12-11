import { describe, expect, it } from "vitest";

import { signTokenWith } from "@/lib/signed-token";
import { issueShortlistTokenWith } from "@/modules/employer-shortlists/tokens";

import { FEED_LINK_DAYS } from "./rules";
import { feedPath, FEED_TOKEN_PURPOSE, issueFeedTokenWith, readFeedTokenWith } from "./tokens";

const SECRET = "test-secret-for-calendar-links-0123456789";
const OTHER_SECRET = "another-secret-for-calendar-links-98765";
const ID = "0f9d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d30";
const ISSUED = new Date("2026-12-01T10:00:00.000Z");
const DAY = 24 * 3600 * 1000;
const at = (days: number) => new Date(ISSUED.getTime() + days * DAY);

describe("calendar link tokens", () => {
  it("reads its own link, also with .ics appended", () => {
    const token = issueFeedTokenWith(SECRET, ID, ISSUED, 2);
    const expected = { feedId: ID, version: 2, capAt: at(FEED_LINK_DAYS), pastCap: false };
    expect(readFeedTokenWith(SECRET, token, at(10))).toEqual(expected);
    expect(readFeedTokenWith(SECRET, `${token}.ics`, at(10))).toEqual(expected);
    expect(readFeedTokenWith(SECRET, `${token}.ics.ics`, at(10))).toBeNull();
    expect(readFeedTokenWith(SECRET, issueFeedTokenWith(SECRET, ID, ISSUED, 1), at(1))?.version).toBe(1);
  });

  it("is the same token for the same link, and a new one for a new version", () => {
    const a = issueFeedTokenWith(SECRET, ID, ISSUED, 3);
    expect(issueFeedTokenWith(SECRET, ID, ISSUED, 3)).toBe(a);
    expect(issueFeedTokenWith(SECRET, ID, ISSUED, 4)).not.toBe(a);
    expect(issueFeedTokenWith(SECRET, ID, at(1), 3)).not.toBe(a);
  });

  it("refuses another purpose, a shortlist link, another secret and tampering", () => {
    const token = issueFeedTokenWith(SECRET, ID, ISSUED, 1);
    expect(readFeedTokenWith(SECRET, signTokenWith(SECRET, "skill-videos", ID, at(30)), at(1))).toBeNull();
    expect(readFeedTokenWith(SECRET, issueShortlistTokenWith(SECRET, ID, ISSUED, 1), at(1))).toBeNull();
    expect(readFeedTokenWith(OTHER_SECRET, token, at(1))).toBeNull();
    const [body, signature] = token.split(".") as [string, string];
    const forgedBody = Buffer.from(JSON.stringify({ s: ID, e: Math.floor(at(800).getTime() / 1000) })).toString("base64url");
    expect(readFeedTokenWith(SECRET, `${forgedBody}.${signature}`, at(1))).toBeNull();
    expect(readFeedTokenWith(SECRET, `${body}.${signature.slice(0, -2)}xx`, at(1))).toBeNull();
    expect(readFeedTokenWith(SECRET, "", at(1))).toBeNull();
    expect(readFeedTokenWith(SECRET, null, at(1))).toBeNull();
  });

  it("refuses a subject that is not a row id, version 0 and oversized input", () => {
    expect(readFeedTokenWith(SECRET, signTokenWith(SECRET, FEED_TOKEN_PURPOSE, "not-a-uuid", at(30)), at(1))).toBeNull();
    expect(readFeedTokenWith(SECRET, signTokenWith(SECRET, FEED_TOKEN_PURPOSE, ID, at(30), 0), at(1))).toBeNull();
    expect(readFeedTokenWith(SECRET, "a".repeat(600), at(1))).toBeNull();
    expect(readFeedTokenWith(SECRET, signTokenWith(SECRET, FEED_TOKEN_PURPOSE, ID.toUpperCase(), at(30), 1), at(1))?.feedId).toBe(ID);
  });

  it("marks a link past its 365 days", () => {
    const token = issueFeedTokenWith(SECRET, ID, ISSUED, 1);
    expect(readFeedTokenWith(SECRET, token, at(FEED_LINK_DAYS - 1))?.pastCap).toBe(false);
    expect(readFeedTokenWith(SECRET, token, at(FEED_LINK_DAYS))?.pastCap).toBe(true);
  });

  it("builds the .ics path with the token encoded", () => {
    const token = issueFeedTokenWith(SECRET, ID, ISSUED, 1);
    expect(feedPath(token)).toBe(`/api/v1/calendar/${token}.ics`);
    expect(feedPath("a/b")).toBe("/api/v1/calendar/a%2Fb.ics");
  });
});
