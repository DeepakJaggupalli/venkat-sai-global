import { describe, expect, it } from "vitest";

import {
  prepCanonicalPath,
  prepGuideFingerprint,
  prepGuideIn,
  prepLanguageAlternates,
  prepPublishedLocales,
  prepReviewCode,
  prepStructureMatches,
  prepTranslationState,
  prepTranslationStatus,
} from "./localise";
import { FIXTURE_EN, FIXTURE_TE, FIXTURE_TE_TEXT } from "./test-fixtures";
import type { PrepGuideRegistry, PrepGuideText, PrepGuideTranslation } from "./types";

const checked = (text: PrepGuideText = FIXTURE_TE_TEXT, en: PrepGuideText = FIXTURE_EN): PrepGuideTranslation => ({
  ...FIXTURE_TE,
  text,
  review: { checkedOn: "2026-12-01", checkedBy: "Telugu-speaking safety officer", code: prepReviewCode(text, en) },
});

const registry = (te: PrepGuideTranslation | null): PrepGuideRegistry => ({ hi: null, te });

/** The text with one string of a section changed (structure unchanged). */
function withItem(text: PrepGuideText, item: string): PrepGuideText {
  const bring = text.sections.bring;
  return { ...text, sections: { ...text.sections, bring: { ...bring, items: [item, ...bring.items.slice(1)] } } };
}

describe("prep guide review code", () => {
  it("is deterministic, XXXX-XXXX, and covers both the English and the translation", () => {
    const code = prepReviewCode(FIXTURE_TE_TEXT, FIXTURE_EN);
    expect(code).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect(prepReviewCode(FIXTURE_TE_TEXT, FIXTURE_EN)).toBe(code);
    expect(prepGuideFingerprint(FIXTURE_TE_TEXT, FIXTURE_EN)).toBe(code.replace("-", ""));
    expect(prepReviewCode(withItem(FIXTURE_TE_TEXT, "మార్చిన అంశం."), FIXTURE_EN)).not.toBe(code);
    expect(prepReviewCode(FIXTURE_TE_TEXT, withItem(FIXTURE_EN, "Changed point."))).not.toBe(code);
  });

  it("compares the structure with the English", () => {
    expect(prepStructureMatches(FIXTURE_TE_TEXT, FIXTURE_EN)).toBe(true);
    const bring = FIXTURE_TE_TEXT.sections.bring;
    const fewer = { ...FIXTURE_TE_TEXT, sections: { ...FIXTURE_TE_TEXT.sections, bring: { ...bring, items: bring.items.slice(1) } } };
    expect(prepStructureMatches(fewer, FIXTURE_EN)).toBe(false);
    const noNote = { ...FIXTURE_TE_TEXT, sections: { ...FIXTURE_TE_TEXT.sections, bring: { heading: bring.heading, paragraphs: bring.paragraphs, items: bring.items } } };
    expect(prepStructureMatches(noNote, FIXTURE_EN)).toBe(false);
    expect(prepStructureMatches({ ...FIXTURE_TE_TEXT, intro: [] }, FIXTURE_EN)).toBe(false);
  });
});

describe("prep guide review gate", () => {
  it("keeps a draft off the site", () => {
    expect(prepTranslationState(FIXTURE_TE, FIXTURE_EN)).toBe("draft");
    const shown = prepGuideIn("te", registry(FIXTURE_TE), FIXTURE_EN);
    expect(shown).toEqual({ text: FIXTURE_EN, locale: "en", review: null });
  });

  it("publishes a checked translation while the code still matches", () => {
    const tr = checked();
    expect(prepTranslationState(tr, FIXTURE_EN)).toBe("published");
    expect(prepTranslationStatus("te", registry(tr), FIXTURE_EN)).toEqual({ state: "published", translation: tr, code: tr.review!.code });
    expect(prepGuideIn("te", registry(tr), FIXTURE_EN)).toEqual({ text: FIXTURE_TE_TEXT, locale: "te", review: tr.review });
    expect(prepGuideIn("hi", registry(tr), FIXTURE_EN).locale).toBe("en");
    expect(prepGuideIn("en", registry(tr), FIXTURE_EN).text).toBe(FIXTURE_EN);
  });

  it("takes a translation offline when the English or the translation changes after the check", () => {
    const tr = checked();
    const english = withItem(FIXTURE_EN, "Changed point.");
    expect(prepTranslationState(tr, english)).toBe("stale");
    expect(prepGuideIn("te", registry(tr), english).locale).toBe("en");
    const edited = { ...tr, text: withItem(FIXTURE_TE_TEXT, "మార్చిన అంశం.") };
    expect(prepTranslationState(edited, FIXTURE_EN)).toBe("stale");
    expect(prepGuideIn("te", registry(edited), FIXTURE_EN).locale).toBe("en");
  });

  it("never publishes a translation whose structure differs, even with a matching code", () => {
    const bring = FIXTURE_TE_TEXT.sections.bring;
    const broken = { ...FIXTURE_TE_TEXT, sections: { ...FIXTURE_TE_TEXT.sections, bring: { ...bring, items: bring.items.slice(1) } } };
    const tr = checked(broken);
    expect(tr.review!.code).toBe(prepReviewCode(broken, FIXTURE_EN));
    expect(prepTranslationState(tr, FIXTURE_EN)).toBe("stale");
    expect(prepGuideIn("te", registry(tr), FIXTURE_EN).locale).toBe("en");
  });

  it("reports a missing translation", () => {
    expect(prepTranslationStatus("hi", registry(FIXTURE_TE), FIXTURE_EN)).toEqual({ state: "missing", translation: null, code: null });
    expect(prepTranslationStatus("te", registry(FIXTURE_TE), FIXTURE_EN)).toMatchObject({ state: "draft", code: prepReviewCode(FIXTURE_TE_TEXT, FIXTURE_EN) });
  });

  it("lists English plus the published languages", () => {
    expect(prepPublishedLocales(registry(FIXTURE_TE), FIXTURE_EN)).toEqual(["en"]);
    expect(prepPublishedLocales(registry(checked()), FIXTURE_EN)).toEqual(["en", "te"]);
  });
});

describe("prep guide canonical paths and hreflang", () => {
  it("is bare for English and ?lang= otherwise", () => {
    expect(prepCanonicalPath("en")).toBe("/prepare");
    expect(prepCanonicalPath("te")).toBe("/prepare?lang=te");
  });

  it("gives alternates only when a translation is published", () => {
    expect(prepLanguageAlternates(["en"])).toBeUndefined();
    const toUrl = (p: string) => `https://example.test${p}`;
    expect(prepLanguageAlternates(["en", "te"], toUrl)).toEqual({
      en: "https://example.test/prepare",
      te: "https://example.test/prepare?lang=te",
      "x-default": "https://example.test/prepare",
    });
  });
});
