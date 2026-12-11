import { describe, expect, it } from "vitest";

import { numberTokensIn } from "@/modules/practice-tests/glossary";
import { TRANSLATED_PRACTICE_LOCALES, type TranslatedPracticeLocale } from "@/modules/practice-tests/locales";

import { PREP_GUIDE_TEXT } from "./english";
import { PREP_LATIN_TERMS, prepLatinTermsIn, prepPlaceholdersIn } from "./glossary";
import { prepReviewCode, prepStructureMatches } from "./localise";
import { stringLeaves } from "./test-fixtures";
import { PREP_GUIDE_TRANSLATIONS, PREP_LANGUAGE_MISSING } from "./translations";
import type { PrepGuideTranslation } from "./types";

/**
 * Rules for the Hindi and Telugu guides in the registry (see the translation rules in types.ts). They run on drafts
 * too, so a translation is in shape before the reviewer sees it.
 */

const translations = TRANSLATED_PRACTICE_LOCALES.flatMap((locale) => {
  const tr = PREP_GUIDE_TRANSLATIONS[locale];
  return tr ? [{ registryLocale: locale, tr }] : [];
});

const SCRIPT: Record<TranslatedPracticeLocale, { own: RegExp; other: RegExp; nativeDigits: RegExp; fullStop: string }> = {
  hi: { own: /[ऀ-ॿ]/, other: /[ఀ-౿]/, nativeDigits: /[०-९]/, fullStop: "।" },
  te: { own: /[ఀ-౿]/, other: /[ऀ-ॿ]/, nativeDigits: /[౦-౯]/, fullStop: "." },
};

const BANNED = /\b(best|No\. ?1|guarantee[ds]?|certified)\b|100%|गारंटी|गारण्टी|గ్యారంటీ|గ్యారెంటీ|హామీ/i;
const MONEY = /₹|\bRs\.?\s|\bINR\b|रुपय|रुपये|రూపాయ/;
const codePoints = (text: string) => [...text].length;

/** [path, English, translated] for every English string; translated is undefined when the translation lacks it. */
function pairs(tr: PrepGuideTranslation): [string, string, string | undefined][] {
  const translated = new Map(stringLeaves(tr.text));
  return stringLeaves(PREP_GUIDE_TEXT).map(([key, en]) => [key, en, translated.get(key)]);
}

describe("prep guide translations", () => {
  it("exist for Hindi and Telugu, filed under their own language", () => {
    expect(translations.map((t) => t.registryLocale)).toEqual([...TRANSLATED_PRACTICE_LOCALES]);
    for (const { registryLocale, tr } of translations) expect(tr.locale).toBe(registryLocale);
  });

  it("have exactly the English structure and strings, all translated", () => {
    for (const { tr } of translations) {
      expect(prepStructureMatches(tr.text), tr.locale).toBe(true);
      expect(stringLeaves(tr.text).map(([key]) => key).sort(), tr.locale).toEqual(stringLeaves(PREP_GUIDE_TEXT).map(([key]) => key).sort());
      for (const [key, en, text] of pairs(tr)) {
        const where = `${tr.locale} ${key}`;
        expect(text?.trim().length, where).toBeGreaterThan(0);
        expect(text, `${where} is still English`).not.toBe(en);
      }
    }
  });

  it("are written in the language's script, with Western digits", () => {
    for (const { tr } of translations) {
      const script = SCRIPT[tr.locale];
      for (const [key, en, text = ""] of pairs(tr)) {
        const where = `${tr.locale} ${key}`;
        expect(text, where).not.toMatch(script.other);
        expect(text, where).not.toMatch(script.nativeDigits);
        if (/[a-z]{3}/.test(en)) expect(text, where).toMatch(script.own);
      }
    }
  });

  it("keep every glossary term, number and placeholder exactly as in the English string", () => {
    for (const { tr } of translations) {
      for (const [key, en, text = ""] of pairs(tr)) {
        const where = `${tr.locale} ${key}`;
        for (const term of prepLatinTermsIn(en)) expect(text.includes(term), `${where} keeps "${term}"`).toBe(true);
        for (const token of numberTokensIn(en)) expect(text.includes(token), `${where} keeps "${token}"`).toBe(true);
        expect(prepPlaceholdersIn(text).sort(), where).toEqual(prepPlaceholdersIn(en).sort());
      }
    }
  });

  it("end sentences, questions and lead-ins as the English does", () => {
    for (const { tr } of translations) {
      const { fullStop } = SCRIPT[tr.locale];
      for (const [key, en, text = ""] of pairs(tr)) {
        const where = `${tr.locale} ${key}`;
        const end = en.trim().slice(-1);
        if (end === ".") expect(text.trim().endsWith(fullStop), `${where} ends with "${fullStop}"`).toBe(true);
        if (end === "?" || end === ":") expect(text.trim().endsWith(end), `${where} ends with "${end}"`).toBe(true);
      }
    }
  });

  it("follow the content rules: no exclamation marks, promises or money", () => {
    for (const { tr } of translations) {
      for (const [key, , text = ""] of pairs(tr)) {
        const where = `${tr.locale} ${key}`;
        expect(text, where).not.toContain("!");
        expect(text, where).not.toMatch(BANNED);
        expect(text, where).not.toMatch(MONEY);
      }
    }
  });

  it("fit search result limits", () => {
    for (const { tr } of translations) {
      expect(codePoints(tr.text.metaTitle), tr.locale).toBeLessThanOrEqual(50);
      expect(codePoints(tr.text.metaDescription), tr.locale).toBeLessThanOrEqual(158);
    }
  });

  it("record a real check of the current text before going public", () => {
    const today = new Date().toISOString().slice(0, 10);
    for (const { tr } of translations) {
      if (!tr.review) continue;
      const { checkedOn, checkedBy, code } = tr.review;
      expect(code, tr.locale).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/);
      expect(checkedOn, tr.locale).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(`${checkedOn}T00:00:00Z`).toISOString().slice(0, 10), `${tr.locale} checkedOn is a real date`).toBe(checkedOn);
      expect(checkedOn <= today, `${tr.locale} checkedOn is not in the future`).toBe(true);
      // A role ("Telugu-speaking safety officer"), never a name, phone number or email address.
      expect(checkedBy.trim().length, tr.locale).toBeGreaterThan(0);
      expect(checkedBy, tr.locale).not.toMatch(/[\d@]/);
      expect(code, `${tr.locale} changed since its check: print the sheet and check it again (review code ${prepReviewCode(tr.text)}), or set review to null.`).toBe(
        prepReviewCode(tr.text),
      );
    }
  });

  it("say 'not yet available' in the language asked for, with the language name left to fill in", () => {
    for (const locale of TRANSLATED_PRACTICE_LOCALES) {
      const text = PREP_LANGUAGE_MISSING[locale];
      expect(text, locale).toContain("{language}");
      expect(text, locale).toMatch(SCRIPT[locale].own);
      expect(text, locale).not.toMatch(SCRIPT[locale].other);
      expect(text.trim().endsWith(SCRIPT[locale].fullStop), locale).toBe(true);
    }
  });
});

describe("prep guide glossary", () => {
  it("covers every abbreviation in the English guide", () => {
    const text = stringLeaves(PREP_GUIDE_TEXT)
      .map(([, value]) => value)
      .join("\n");
    const found = new Set([...text.matchAll(/(?<![A-Za-z0-9-])([A-Z][A-Z&]*[A-Z])s?(?![A-Za-z0-9])/g)].map((m) => m[1]!));
    const glossary = new Set<string>(PREP_LATIN_TERMS);
    expect([...found].filter((term) => !glossary.has(term)), "add new terms to PREP_LATIN_TERMS in glossary.ts (or reword the English)").toEqual([]);
  });

  it("finds terms case-sensitively on word boundaries, with a plural s", () => {
    expect(prepLatinTermsIn("Send your CVs on WhatsApp to Venkat Sai, then check eMigrate and PPE.")).toEqual(["CV", "WhatsApp", "Venkat Sai", "eMigrate", "PPE"]);
    expect(prepLatinTermsIn("emigrate, recruit, CVE and PPEX are not terms")).toEqual([]);
    expect(prepLatinTermsIn("Venkat Saiలో ECR పాస్‌పోర్ట్")).toEqual(["Venkat Sai", "ECR"]);
    expect(prepPlaceholdersIn("Checked on {date}, again {date}.")).toEqual(["{date}"]);
  });
});
