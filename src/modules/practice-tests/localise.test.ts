import { describe, expect, it } from "vitest";

import {
  formatReviewCode,
  localisePracticeTest,
  offeredLocales,
  practiceCanonicalPath,
  practiceLanguageAlternates,
  practiceTestIn,
  practiceTranslationStatus,
  publishedLocales,
  reviewCode,
  translationFingerprint,
  translationState,
} from "./localise";
import type { PracticeTest, PracticeTestTranslation, PracticeTranslationRegistry } from "./types";

const TEST: PracticeTest = {
  slug: "fixture",
  name: "Fixture",
  title: "Fixture practice test",
  metaTitle: "Fixture practice test with answers",
  metaDescription: "Fixture questions.",
  summary: "Questions used by the tests.",
  suits: "Testers",
  trades: "all",
  questions: [
    { id: "fixture-1", question: "One?", options: ["a", "b", "c", "d"], correctIndex: 2, explanation: "Because c." },
    { id: "fixture-2", question: "Two?", options: ["e", "f", "g", "h"], correctIndex: 0, explanation: "Because e." },
  ],
};

const DRAFT: PracticeTestTranslation = {
  slug: "fixture",
  locale: "te",
  review: null,
  name: "ఫిక్స్చర్",
  title: "ఫిక్స్చర్ ప్రాక్టీస్ టెస్ట్",
  metaTitle: "ఫిక్స్చర్ టెస్ట్",
  metaDescription: "ఫిక్స్చర్ ప్రశ్నలు.",
  summary: "టెస్టుల కోసం ప్రశ్నలు.",
  suits: "టెస్టర్లు",
  questions: {
    "fixture-1": { question: "ఒకటి?", options: ["అ", "ఆ", "ఇ", "ఈ"], explanation: "ఎందుకంటే ఇ." },
    "fixture-2": { question: "రెండు?", options: ["ఉ", "ఊ", "ఎ", "ఏ"], explanation: "ఎందుకంటే ఉ." },
  },
};

const checked = (tr: PracticeTestTranslation, test: PracticeTest = TEST): PracticeTestTranslation => ({
  ...tr,
  review: { checkedOn: "2026-11-02", checkedBy: "Telugu-speaking trade instructor", code: reviewCode(test, tr) },
});

const PUBLISHED = checked(DRAFT);
const registry = (te: PracticeTestTranslation[] = [], hi: PracticeTestTranslation[] = []): PracticeTranslationRegistry => ({ hi, te });

const withQuestion = (index: number, change: Partial<PracticeTest["questions"][number]>): PracticeTest => ({
  ...TEST,
  questions: TEST.questions.map((q, i) => (i === index ? { ...q, ...change } : q)),
});

describe("review code", () => {
  it("is stable for the same text and readable on paper", () => {
    expect(translationFingerprint(TEST, DRAFT)).toBe(translationFingerprint({ ...TEST }, { ...DRAFT }));
    expect(translationFingerprint(TEST, DRAFT)).toMatch(/^[0-9A-F]{8}$/);
    expect(reviewCode(TEST, DRAFT)).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect(formatReviewCode("3FA28C1B")).toBe("3FA2-8C1B");
  });

  it("changes when the English question, an option, the option order, the answer or the explanation changes", () => {
    const code = reviewCode(TEST, DRAFT);
    const changed = [
      withQuestion(0, { question: "One, again?" }),
      withQuestion(0, { options: ["a", "b", "c", "x"] }),
      withQuestion(0, { options: ["b", "a", "c", "d"] }),
      withQuestion(0, { correctIndex: 1 }),
      withQuestion(1, { explanation: "Because e, really." }),
    ];
    for (const test of changed) expect(reviewCode(test, DRAFT)).not.toBe(code);
  });

  it("changes when any translated string changes", () => {
    const code = reviewCode(TEST, DRAFT);
    const q1 = DRAFT.questions["fixture-1"]!;
    const changed: PracticeTestTranslation[] = [
      { ...DRAFT, name: "మార్పు" },
      { ...DRAFT, title: "మార్పు" },
      { ...DRAFT, metaTitle: "మార్పు" },
      { ...DRAFT, metaDescription: "మార్పు" },
      { ...DRAFT, summary: "మార్పు" },
      { ...DRAFT, suits: "మార్పు" },
      { ...DRAFT, questions: { ...DRAFT.questions, "fixture-1": { ...q1, question: "మార్పు?" } } },
      { ...DRAFT, questions: { ...DRAFT.questions, "fixture-1": { ...q1, options: ["అ", "ఆ", "ఇ", "ఉ"] } } },
      { ...DRAFT, questions: { ...DRAFT.questions, "fixture-1": { ...q1, explanation: "మార్పు." } } },
    ];
    for (const tr of changed) expect(reviewCode(TEST, tr)).not.toBe(code);
  });

  it("does not change for English page details the translation does not depend on", () => {
    expect(reviewCode({ ...TEST, metaTitle: "Another title", summary: "Another summary.", trades: ["welder"] }, DRAFT)).toBe(reviewCode(TEST, DRAFT));
  });
});

describe("translationState", () => {
  it("is draft without a check, published while the code matches, and stale after a change", () => {
    expect(translationState(TEST, DRAFT)).toBe("draft");
    expect(translationState(TEST, PUBLISHED)).toBe("published");
    expect(translationState(TEST, { ...PUBLISHED, title: "మార్పు" })).toBe("stale");
    expect(translationState(withQuestion(0, { correctIndex: 0 }), PUBLISHED)).toBe("stale");
  });

  it("never publishes an incomplete translation, even with a matching code", () => {
    const partial: PracticeTestTranslation = { ...DRAFT, questions: { "fixture-1": DRAFT.questions["fixture-1"]! } };
    expect(translationState(TEST, checked(partial))).toBe("stale");
    const extra: PracticeTestTranslation = { ...DRAFT, questions: { ...DRAFT.questions, "fixture-9": DRAFT.questions["fixture-1"]! } };
    expect(translationState(TEST, checked(extra))).toBe("stale");
  });

  it("reports a missing translation for the Command Centre", () => {
    expect(practiceTranslationStatus(TEST, "hi", registry([PUBLISHED]))).toEqual({ state: "missing", translation: null, code: null });
    expect(practiceTranslationStatus(TEST, "te", registry([PUBLISHED]))).toEqual({ state: "published", translation: PUBLISHED, code: reviewCode(TEST, PUBLISHED) });
  });
});

describe("localisePracticeTest", () => {
  it("swaps in the translated text but keeps the English ids, order, answer key and trades", () => {
    const shown = localisePracticeTest(TEST, DRAFT);
    expect(shown.slug).toBe("fixture");
    expect(shown.title).toBe(DRAFT.title);
    expect(shown.trades).toBe("all");
    expect(shown.questions.map((q) => q.id)).toEqual(["fixture-1", "fixture-2"]);
    expect(shown.questions.map((q) => q.correctIndex)).toEqual([2, 0]);
    expect(shown.questions[0]).toMatchObject({ question: "ఒకటి?", options: ["అ", "ఆ", "ఇ", "ఈ"], explanation: "ఎందుకంటే ఇ." });
  });
});

describe("practiceTestIn", () => {
  it("shows a published translation with its check", () => {
    const shown = practiceTestIn(TEST, "te", registry([PUBLISHED]));
    expect(shown.locale).toBe("te");
    expect(shown.test.title).toBe(DRAFT.title);
    expect(shown.review).toEqual(PUBLISHED.review);
  });

  it("falls back to English for draft, stale and missing translations", () => {
    for (const reg of [registry([DRAFT]), registry([{ ...PUBLISHED, summary: "మార్పు" }]), registry()]) {
      const shown = practiceTestIn(TEST, "te", reg);
      expect(shown).toEqual({ test: TEST, locale: "en", review: null });
    }
    expect(practiceTestIn(TEST, "en", registry([PUBLISHED]))).toEqual({ test: TEST, locale: "en", review: null });
  });

  it("lists the published languages per test and across tests", () => {
    const other: PracticeTest = { ...TEST, slug: "other" };
    expect(publishedLocales(TEST, registry([PUBLISHED]))).toEqual(["en", "te"]);
    expect(publishedLocales(TEST, registry([DRAFT]))).toEqual(["en"]);
    expect(publishedLocales(other, registry([PUBLISHED]))).toEqual(["en"]);
    expect(offeredLocales(registry([PUBLISHED]), [TEST, other])).toEqual(["en", "te"]);
    expect(offeredLocales(registry([DRAFT], [{ ...DRAFT, locale: "hi" }]), [TEST, other])).toEqual(["en"]);
  });
});

describe("language paths", () => {
  it("keeps the English canonical bare and adds ?lang= for other languages", () => {
    expect(practiceCanonicalPath("welder", "en")).toBe("/practice-tests/welder");
    expect(practiceCanonicalPath("welder", "te")).toBe("/practice-tests/welder?lang=te");
    expect(practiceCanonicalPath(null, "en")).toBe("/practice-tests");
    expect(practiceCanonicalPath(null, "hi")).toBe("/practice-tests?lang=hi");
  });

  it("gives hreflang alternates only when a translation is published, with English as x-default", () => {
    expect(practiceLanguageAlternates("welder", ["en"])).toBeUndefined();
    expect(practiceLanguageAlternates("welder", ["en", "te"], (path) => `https://example.test${path}`)).toEqual({
      en: "https://example.test/practice-tests/welder",
      te: "https://example.test/practice-tests/welder?lang=te",
      "x-default": "https://example.test/practice-tests/welder",
    });
    expect(practiceLanguageAlternates(null, ["en", "hi", "te"])).toEqual({
      en: "/practice-tests",
      hi: "/practice-tests?lang=hi",
      te: "/practice-tests?lang=te",
      "x-default": "/practice-tests",
    });
  });
});
