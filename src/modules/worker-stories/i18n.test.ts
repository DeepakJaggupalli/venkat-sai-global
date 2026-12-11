import { describe, expect, it, vi } from "vitest";

import commonEn from "@/i18n/messages/en/common.json";
import commonHi from "@/i18n/messages/hi/common.json";
import commonTe from "@/i18n/messages/te/common.json";
import en from "@/i18n/messages/en/worker-story.json";
import hi from "@/i18n/messages/hi/worker-story.json";
import te from "@/i18n/messages/te/worker-story.json";
import { localisedStoryFailure, STORY_ERROR_CODES } from "@/components/worker-stories/labels";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

import { myStoryLabels, storyCardLabels, storyErrorLabels, storyFormLabels, storyTranslator, storyWhatsappMessage } from "./i18n";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const enMap: Record<string, string> = en;
const names = { firstName: "Ravi", initials: "R. K." };

function leaves(value: unknown): unknown[] {
  return value && typeof value === "object" ? Object.values(value).flatMap(leaves) : [value];
}

describe("worker-story catalogue", () => {
  it("has the same keys and placeholders in en, hi and te, never empty and without exclamation marks", () => {
    for (const [name, map] of [
      ["en", en],
      ["hi", hi],
      ["te", te],
    ] as const) {
      const other: Record<string, string> = map;
      expect(Object.keys(other).sort(), name).toEqual(Object.keys(enMap).sort());
      for (const key of Object.keys(enMap)) {
        expect(placeholders(other[key]!), `${name} ${key}`).toEqual(placeholders(enMap[key]!));
        expect(other[key]!.trim().length, `${name} ${key}`).toBeGreaterThan(0);
        expect(other[key], `${name} ${key}`).not.toContain("!");
      }
    }
  });

  it("promises no jobs, salaries or results (English copy)", () => {
    for (const [key, text] of Object.entries(enMap)) expect(text, key).not.toMatch(/guarantee|reward|\bprize\b|registration fee|deposit/i);
  });

  it("has the People Portal menu label in every language", () => {
    for (const map of [commonEn, commonHi, commonTe] as Record<string, string>[]) expect(map["nav.myStory"]?.trim()).toBeTruthy();
  });

  it("translates every label and error the worker sees", () => {
    for (const locale of ["en", "hi", "te"] as const) {
      const t = storyTranslator(locale);
      const errors = storyErrorLabels(t);
      for (const code of [...STORY_ERROR_CODES, "generic"] as const) expect(errors[code], `${locale} ${code}`).not.toMatch(/^error\./);
      const all = [storyFormLabels(t, names), myStoryLabels(t, { sentOn: "1 December 2026", names }), storyCardLabels(t)];
      for (const leaf of all.flatMap(leaves)) {
        expect(typeof leaf, locale).toBe("string");
        expect(leaf as string, locale).not.toMatch(/^[a-z]+\.[a-zA-Z_.]+$/);
      }
    }
  });

  it("asks to check the fields for field mistakes, and keeps 'something went wrong' for real failures", () => {
    const errors = storyErrorLabels(storyTranslator("hi"));
    const fromRoute = localisedStoryFailure({ ok: false, error: "Please check the highlighted fields.", code: "invalid", fieldErrors: { story: ["error.story_short"] } }, errors);
    expect(fromRoute).toMatchObject({ ok: false, error: errors.invalid, fieldErrors: { story: [errors.story_short] } });
    // createFormAction sends zod failures without a code.
    expect(localisedStoryFailure({ ok: false, error: "Please correct the highlighted fields.", fieldErrors: { nameStyle: ["error.name_style"] } }, errors)).toMatchObject({ error: errors.invalid });
    expect(localisedStoryFailure({ ok: false, error: "x", code: "rate_limited" }, errors)).toMatchObject({ error: errors.rate_limited });
    expect(localisedStoryFailure({ ok: false, error: "Something went wrong.", code: "server_error" }, errors)).toMatchObject({ error: errors.generic });
    expect(localisedStoryFailure(null, errors)).toBeNull();
  });

  it("puts the link last in the WhatsApp texts, in the worker's language", () => {
    const url = "https://example.test/checkin/ABCD1234EFGH/story?lang=te";
    for (const locale of ["en", "hi", "te"] as const) {
      for (const kind of ["ask", "confirm"] as const) {
        const text = storyWhatsappMessage(kind, locale, "Ravi", url);
        expect(text.endsWith(url), `${locale} ${kind}`).toBe(true);
        expect(text, `${locale} ${kind}`).toContain("Ravi");
      }
    }
    expect(storyWhatsappMessage("ask", "en", "", url)).not.toMatch(/\s,/);
  });
});
