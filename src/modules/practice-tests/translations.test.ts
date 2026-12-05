import { describe, expect, it } from "vitest";

import { PRACTICE_TESTS, practiceTestBySlug } from "./content";
import { LATIN_TERMS, latinTermsIn, numberTokensIn } from "./glossary";
import { TRANSLATED_PRACTICE_LOCALES, type TranslatedPracticeLocale } from "./locales";
import { reviewCode } from "./localise";
import { PRACTICE_TRANSLATIONS } from "./translations";
import type { PracticeQuestion, PracticeTest, PracticeTestTranslation } from "./types";

/**
 * Rules for every Hindi and Telugu translation in the registry (see the translation rules in types.ts). They run on
 * drafts too, so a translation is in shape before the reviewer sees it.
 */

const translations = TRANSLATED_PRACTICE_LOCALES.flatMap((locale) => PRACTICE_TRANSLATIONS[locale].map((tr) => ({ registryLocale: locale, tr })));

const SCRIPT: Record<TranslatedPracticeLocale, { own: RegExp; other: RegExp; nativeDigits: RegExp; fullStop: string }> = {
  hi: { own: /[ऀ-ॿ]/, other: /[ఀ-౿]/, nativeDigits: /[०-९]/, fullStop: "।" },
  te: { own: /[ఀ-౿]/, other: /[ऀ-ॿ]/, nativeDigits: /[౦-౯]/, fullStop: "." },
};

const BANNED = /\b(best|No\. ?1|guarantee[ds]?|certified|100%)|गारंटी|गारण्टी|గ్యారంటీ|గ్యారెంటీ|హామీ/i;
const MONEY = /₹|\bRs\.?\s|\bINR\b|रुपय|रुपये|రూపాయ/;

const normalise = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");
const sentences = (text: string) => text.trim().split(/(?<=[.?!।])\s+/).filter(Boolean);
const codePoints = (text: string) => [...text].length;

function english(tr: PracticeTestTranslation): PracticeTest {
  const test = practiceTestBySlug(tr.slug);
  if (!test) throw new Error(`No English test "${tr.slug}" for the ${tr.locale} translation`);
  return test;
}

/** [label, English text, translated text] for every translated field, question by question. */
function fieldPairs(test: PracticeTest, tr: PracticeTestTranslation): [string, string, string][] {
  const pairs: [string, string, string][] = [
    ["name", test.name, tr.name],
    ["title", test.title, tr.title],
    ["metaTitle", test.metaTitle, tr.metaTitle],
    ["metaDescription", test.metaDescription, tr.metaDescription],
    ["summary", test.summary, tr.summary],
    ["suits", test.suits, tr.suits],
  ];
  for (const q of test.questions) {
    const t = tr.questions[q.id];
    if (!t) continue;
    pairs.push([`${q.id} question`, q.question, t.question]);
    q.options.forEach((option, i) => pairs.push([`${q.id} option ${i + 1}`, option, t.options[i]]));
    pairs.push([`${q.id} explanation`, q.explanation, t.explanation]);
  }
  return pairs;
}

/** The English question with the translated text, for the giveaway check. */
function translatedQuestions(test: PracticeTest, tr: PracticeTestTranslation): PracticeQuestion[] {
  return test.questions.flatMap((q) => {
    const t = tr.questions[q.id];
    return t ? [{ ...q, options: t.options }] : [];
  });
}

describe("practice test translations", () => {
  it("are filed under their own language, translate a real test, and appear once per test and language", () => {
    for (const { registryLocale, tr } of translations) {
      const where = `${registryLocale}/${tr.slug}`;
      expect(tr.locale, where).toBe(registryLocale);
      expect(practiceTestBySlug(tr.slug), where).toBeDefined();
    }
    for (const locale of TRANSLATED_PRACTICE_LOCALES) {
      const slugs = PRACTICE_TRANSLATIONS[locale].map((tr) => tr.slug);
      expect(new Set(slugs).size, locale).toBe(slugs.length);
    }
  });

  it("translate exactly the English questions, keyed by their ids", () => {
    for (const { tr } of translations) {
      expect(Object.keys(tr.questions).sort(), `${tr.locale}/${tr.slug}`).toEqual(english(tr).questions.map((q) => q.id).sort());
    }
  });

  it("give each question four different options and end it with a question mark", () => {
    for (const { tr } of translations) {
      for (const [id, q] of Object.entries(tr.questions)) {
        const where = `${tr.locale} ${id}`;
        expect(q.question.trim().endsWith("?"), where).toBe(true);
        expect(q.options, where).toHaveLength(4);
        for (const option of q.options) expect(option.trim().length, where).toBeGreaterThan(0);
        expect(new Set(q.options.map(normalise)).size, where).toBe(4);
      }
    }
  });

  it("explain every answer in one or two sentences ending with the language's full stop", () => {
    for (const { tr } of translations) {
      for (const [id, q] of Object.entries(tr.questions)) {
        const where = `${tr.locale} ${id}`;
        expect(q.explanation.trim().length, where).toBeGreaterThan(20);
        expect(q.explanation.trim().endsWith(SCRIPT[tr.locale].fullStop), where).toBe(true);
        expect(sentences(q.explanation).length, where).toBeLessThanOrEqual(2);
      }
    }
  });

  it("are written in the language's script, with Western digits", () => {
    for (const { tr } of translations) {
      const script = SCRIPT[tr.locale];
      for (const [label, en, text] of fieldPairs(english(tr), tr)) {
        const where = `${tr.locale}/${tr.slug} ${label}`;
        expect(text, where).not.toMatch(script.other);
        expect(text, where).not.toMatch(script.nativeDigits);
        // An option that is only a code or a number in English ("6G", "R-22") may stay exactly that.
        if (/[a-z]{3}/.test(en)) expect(text, where).toMatch(script.own);
      }
    }
  });

  it("keep every technical term and number exactly as in the English field", () => {
    for (const { tr } of translations) {
      for (const [label, en, text] of fieldPairs(english(tr), tr)) {
        const where = `${tr.locale}/${tr.slug} ${label}`;
        for (const term of latinTermsIn(en)) expect(text.includes(term), `${where} keeps "${term}"`).toBe(true);
        for (const token of numberTokensIn(en)) expect(text.includes(token), `${where} keeps "${token}"`).toBe(true);
      }
    }
  });

  it("follow the content rules: no exclamation marks, promises or money", () => {
    for (const { tr } of translations) {
      for (const [label, , text] of fieldPairs(english(tr), tr)) {
        const where = `${tr.locale}/${tr.slug} ${label}`;
        expect(text, where).not.toContain("!");
        expect(text, where).not.toMatch(BANNED);
        expect(text, where).not.toMatch(MONEY);
      }
    }
  });

  // Translating must not turn the right answer into the obvious longest option.
  it("do not make the right answer the longest option in most questions", () => {
    for (const { tr } of translations) {
      const questions = translatedQuestions(english(tr), tr);
      const giveaways = questions.filter((q) => q.options.every((o, i) => i === q.correctIndex || codePoints(o) < codePoints(q.options[q.correctIndex]))).length;
      expect(giveaways, `${tr.locale}/${tr.slug}`).toBeLessThanOrEqual(Math.ceil(questions.length / 2));
    }
  });

  it("fit search result limits", () => {
    for (const { tr } of translations) {
      const where = `${tr.locale}/${tr.slug}`;
      expect(codePoints(tr.metaTitle), where).toBeLessThanOrEqual(50);
      expect(codePoints(tr.metaDescription), where).toBeLessThanOrEqual(158);
      for (const field of [tr.name, tr.title, tr.summary, tr.suits]) expect(field.trim().length, where).toBeGreaterThan(0);
    }
  });

  it("record a real check of the current text before going public", () => {
    const today = new Date().toISOString().slice(0, 10);
    for (const { tr } of translations) {
      if (!tr.review) continue;
      const where = `${tr.locale}/${tr.slug}`;
      const { checkedOn, checkedBy, code } = tr.review;
      expect(checkedOn, where).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(`${checkedOn}T00:00:00Z`).toISOString().slice(0, 10), `${where} checkedOn is a real date`).toBe(checkedOn);
      expect(checkedOn <= today, `${where} checkedOn is not in the future`).toBe(true);
      // A role ("Telugu-speaking welding instructor"), never a name, phone number or email address.
      expect(checkedBy.trim().length, where).toBeGreaterThan(0);
      expect(checkedBy, where).not.toMatch(/[\d@]/);
      expect(
        code,
        `${where}: the text changed after the check (review code ${reviewCode(english(tr), tr)}). Get the new sheet checked and record its code, or set review to null.`,
      ).toBe(reviewCode(english(tr), tr));
    }
  });
});

describe("glossary", () => {
  it("covers every abbreviation and test position code in the English tests", () => {
    const text = PRACTICE_TESTS.flatMap((t) => [t.name, t.title, t.metaTitle, t.metaDescription, t.summary, t.suits, ...t.questions.flatMap((q) => [q.question, ...q.options, q.explanation])]).join("\n");
    const found = new Set([...text.matchAll(/(?<![A-Za-z0-9-])([A-Z][A-Z&]*[A-Z]|[A-Z]-\d+|\d[A-Z])s?(?![A-Za-z0-9])/g)].map((m) => m[1]!));
    const glossary = new Set<string>(LATIN_TERMS);
    const missing = [...found].filter((term) => !glossary.has(term));
    expect(missing, "add new terms to LATIN_TERMS in glossary.ts (or reword the English)").toEqual([]);
  });

  it("finds terms on word boundaries, with a plural s, and numbers with their units", () => {
    expect(latinTermsIn("Test RCDs and the MCB, then TIG (GTAW) and 6G.")).toEqual(["RCD", "MCB", "TIG", "GTAW", "6G"]);
    expect(latinTermsIn("TRACE and ACT are words, not AC or TR")).toEqual(["AC", "TR"]);
    expect(latinTermsIn("R-22 and T&P valves")).toEqual(["R-22", "T&P"]);
    expect(numberTokensIn("A 12 V lamp, 3.5 kW, 2,000 W and 45 degrees")).toEqual(["12 V", "3.5 kW", "2,000 W", "45"]);
    expect(numberTokensIn("The 6G, 3D and R-22 codes")).toEqual([]);
    expect(numberTokensIn("A fuse rated 13 A")).toEqual(["13 A"]);
  });
});
