import { describe, expect, it } from "vitest";

import { signTokenWith } from "@/lib/signed-token";

import { LINK_MAX_DAYS } from "./constants";
import { issueSheetTokenWith, readSheetTokenWith, SHEET_TOKEN_PURPOSE, sheetPath } from "./tokens";

const SECRET = "test-secret-for-score-sheet-links-0123456789";
const OTHER_SECRET = "another-secret-for-score-sheet-links-98765";
const ID = "4b1d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d31";
const ISSUED = new Date("2026-12-11T05:00:00.000Z");
const DAY = 24 * 3600 * 1000;
const at = (days: number) => new Date(ISSUED.getTime() + days * DAY);

describe("score sheet tokens", () => {
  it("gives the same token for the same link (Copy link copies the same URL) and a new one per version", () => {
    const a = issueSheetTokenWith(SECRET, ID, ISSUED, 1);
    expect(issueSheetTokenWith(SECRET, ID, ISSUED, 1)).toBe(a);
    expect(issueSheetTokenWith(SECRET, ID, ISSUED, 2)).not.toBe(a);
    expect(issueSheetTokenWith(SECRET, ID, at(1), 1)).not.toBe(a);
  });

  it("round-trips the sheet, its version and the 30-day cap", () => {
    expect(readSheetTokenWith(SECRET, issueSheetTokenWith(SECRET, ID, ISSUED, 3), at(2))).toEqual({ sheetId: ID, version: 3, capAt: at(LINK_MAX_DAYS), pastCap: false });
    expect(readSheetTokenWith(SECRET, issueSheetTokenWith(SECRET, ID, ISSUED, 1), at(2))?.version).toBe(1);
  });

  it("refuses another purpose, another secret and tampering", () => {
    const token = issueSheetTokenWith(SECRET, ID, ISSUED, 1);
    expect(readSheetTokenWith(SECRET, signTokenWith(SECRET, "employer-shortlist", ID, at(30)), at(1))).toBeNull();
    expect(readSheetTokenWith(OTHER_SECRET, token, at(1))).toBeNull();
    const [body, signature] = token.split(".") as [string, string];
    const forgedBody = Buffer.from(JSON.stringify({ s: ID, e: Math.floor(at(400).getTime() / 1000), v: 9 })).toString("base64url");
    expect(readSheetTokenWith(SECRET, `${forgedBody}.${signature}`, at(1))).toBeNull();
    expect(readSheetTokenWith(SECRET, `${body}.${signature.slice(0, -2)}xx`, at(1))).toBeNull();
    expect(readSheetTokenWith(SECRET, "", at(1))).toBeNull();
    expect(readSheetTokenWith(SECRET, undefined, at(1))).toBeNull();
  });

  it("still reads a genuine token past its cap, marked pastCap (the page says expired, not 404)", () => {
    const token = issueSheetTokenWith(SECRET, ID, ISSUED, 1);
    expect(readSheetTokenWith(SECRET, token, at(LINK_MAX_DAYS - 1))?.pastCap).toBe(false);
    expect(readSheetTokenWith(SECRET, token, at(LINK_MAX_DAYS))).toMatchObject({ sheetId: ID, version: 1, pastCap: true });
    expect(readSheetTokenWith(OTHER_SECRET, token, at(400))).toBeNull();
  });

  it("refuses a subject that is not a sheet id and versions below 1; lower-cases the id", () => {
    expect(readSheetTokenWith(SECRET, signTokenWith(SECRET, SHEET_TOKEN_PURPOSE, "not-a-uuid", at(30)), at(1))).toBeNull();
    expect(readSheetTokenWith(SECRET, signTokenWith(SECRET, SHEET_TOKEN_PURPOSE, ID, at(30), 0), at(1))).toBeNull();
    expect(readSheetTokenWith(SECRET, signTokenWith(SECRET, SHEET_TOKEN_PURPOSE, ID.toUpperCase(), at(30), 1), at(1))?.sheetId).toBe(ID);
  });

  it("builds the page path with the token encoded", () => {
    const token = issueSheetTokenWith(SECRET, ID, ISSUED, 1);
    expect(sheetPath(token)).toBe(`/interview-scores/${token}`);
    expect(sheetPath("a/b")).toBe("/interview-scores/a%2Fb");
  });
});
