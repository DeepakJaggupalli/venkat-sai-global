import { describe, expect, it } from "vitest";

import { ARABIC_FOR_WORK, ARABIC_PHRASES, PHRASE_GROUPS } from "./arabic-phrases";

const ARABIC = /\p{Script=Arabic}/u;
const TELUGU = /\p{Script=Telugu}/u;
const DEVANAGARI = /\p{Script=Devanagari}/u;

/** True when the text has letters, and every character is a letter or mark of the script, a space or punctuation. */
function writtenIn(text: string, script: RegExp): boolean {
  let letters = 0;
  for (const ch of text) {
    if (/[\s\p{P}]/u.test(ch)) continue;
    if (!script.test(ch) || !/[\p{L}\p{M}]/u.test(ch)) return false;
    letters++;
  }
  return letters > 0;
}

const pageText = [ARABIC_FOR_WORK.title, ARABIC_FOR_WORK.metaDescription, ARABIC_FOR_WORK.h1, ...ARABIC_FOR_WORK.intro, ...ARABIC_FOR_WORK.howToRead, ARABIC_FOR_WORK.closingNote, ...PHRASE_GROUPS.flatMap((g) => [g.title, g.intro]), ...ARABIC_PHRASES.flatMap((p) => [p.english, p.note ?? ""])].join("\n");

describe("Arabic for work phrasebook", () => {
  it("gives every phrase and group a unique id", () => {
    const ids = ARABIC_PHRASES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    const groupIds = PHRASE_GROUPS.map((g) => g.id);
    expect(new Set(groupIds).size).toBe(groupIds.length);
    for (const id of [...ids, ...groupIds]) expect(id).toMatch(/^[a-z][a-z0-9-]*$/);
  });

  it("fills every field", () => {
    for (const g of PHRASE_GROUPS) {
      expect(g.title.trim(), g.id).not.toBe("");
      expect(g.intro.trim(), g.id).not.toBe("");
      expect(g.phrases.length, g.id).toBeGreaterThan(0);
    }
    for (const p of ARABIC_PHRASES) {
      for (const value of [p.english, p.arabic, p.latin, p.telugu, p.hindi]) expect(value.trim(), p.id).not.toBe("");
      if (p.note !== undefined) expect(p.note.trim(), p.id).not.toBe("");
    }
  });

  it("writes the Arabic in Arabic letters only", () => {
    for (const p of ARABIC_PHRASES) expect(writtenIn(p.arabic, ARABIC), `${p.id}: ${p.arabic}`).toBe(true);
  });

  it("writes the Telugu sound guide in Telugu script and the Hindi one in Devanagari", () => {
    for (const p of ARABIC_PHRASES) {
      expect(writtenIn(p.telugu, TELUGU), `${p.id}: ${p.telugu}`).toBe(true);
      expect(writtenIn(p.hindi, DEVANAGARI), `${p.id}: ${p.hindi}`).toBe(true);
    }
  });

  it("keeps Latin letters out of the Telugu and Hindi sound guides", () => {
    for (const p of ARABIC_PHRASES) {
      expect(p.telugu, p.id).not.toMatch(/\p{Script=Latin}/u);
      expect(p.hindi, p.id).not.toMatch(/\p{Script=Latin}/u);
    }
  });

  it("uses plain English letters for the sound guide, the meaning and the notes", () => {
    for (const p of ARABIC_PHRASES) {
      expect(p.latin, p.id).toMatch(/^[a-z' ,.?-]+$/);
      expect(p.english, p.id).toMatch(/^[\x20-\x7e]+$/);
      if (p.note) expect(p.note, p.id).toMatch(/^[\x20-\x7e]+$/);
    }
  });

  it("shows 0 to 10 with the Eastern Arabic digits next to the normal ones", () => {
    const numbers = PHRASE_GROUPS.find((g) => g.id === "numbers");
    expect(numbers?.phrases.map((p) => p.digits?.western)).toEqual(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
    for (const p of numbers?.phrases ?? []) {
      const eastern = p.digits?.eastern ?? "";
      expect(eastern, p.id).toMatch(/^[٠-٩]+$/);
      expect([...eastern].map((d) => d.charCodeAt(0) - 0x0660).join(""), p.id).toBe(p.digits?.western);
    }
    expect(ARABIC_PHRASES.filter((p) => p.digits).length).toBe(11);
  });

  it("has about 100 phrases in about 10 groups, with safety at the top", () => {
    expect(ARABIC_PHRASES.length).toBeGreaterThanOrEqual(90);
    expect(ARABIC_PHRASES.length).toBeLessThanOrEqual(130);
    expect(PHRASE_GROUPS.length).toBeGreaterThanOrEqual(8);
    expect(PHRASE_GROUPS.length).toBeLessThanOrEqual(12);
    expect(PHRASE_GROUPS[0]?.id).toBe("safety");
  });

  it("fits search result limits and follows the content rules", () => {
    expect(ARABIC_FOR_WORK.title.length).toBeLessThanOrEqual(50);
    expect(ARABIC_FOR_WORK.metaDescription.length).toBeLessThanOrEqual(158);
    expect(pageText).toContain("Venkat Sai never charges candidates a placement fee");
    expect(pageText).not.toMatch(/\b(best|No\. ?1|guarantee[ds]?|100%)\b/i);
    // No money amounts: currencies appear only as names.
    expect(pageText).not.toMatch(/₹|\bRs\.?\s|\b(INR|AED|SAR|QAR|KWD|OMR|BHD)\b|\d+\s*(riyals?|dirhams?|dinars?)/i);
  });

  it("shows existing phrases on the card at the top", () => {
    for (const id of ARABIC_FOR_WORK.sampleIds) expect(ARABIC_PHRASES.some((p) => p.id === id), id).toBe(true);
  });
});
