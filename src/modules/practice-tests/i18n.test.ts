import { beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/i18n/messages/en/practice-tests.json";
import hi from "@/i18n/messages/hi/practice-tests.json";
import te from "@/i18n/messages/te/practice-tests.json";

const { cookieJar, on } = vi.hoisted(() => ({ cookieJar: new Map<string, string>(), on: new Set<string>() }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name) } : undefined) }),
}));
vi.mock("@/modules/settings/feature-gate", () => ({ featureOn: vi.fn(async (key: string) => on.has(key)) }));

import { pickPracticeLocale, practiceNextStepLabels, practiceNoteLabels, practiceQuizLabels, practiceTranslator, resolvePracticeLanguage } from "./i18n";
import { practiceShareText } from "./score";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

/** Every value inside a labels object (nested), so the test fails if a function or non-string slips in. */
function leaves(value: unknown): unknown[] {
  return value && typeof value === "object" ? Object.values(value).flatMap(leaves) : [value];
}

describe("practice-tests catalogue", () => {
  it("has the same keys and placeholders in en, hi and te, translated and never empty", () => {
    const enMap: Record<string, string> = en;
    for (const [name, map] of [
      ["hi", hi],
      ["te", te],
    ] as const) {
      const other: Record<string, string> = map;
      expect(Object.keys(other).sort(), name).toEqual(Object.keys(enMap).sort());
      for (const key of Object.keys(enMap)) {
        expect(placeholders(other[key]!), `${name} ${key}`).toEqual(placeholders(enMap[key]!));
        expect(other[key]!.trim().length, `${name} ${key}`).toBeGreaterThan(0);
        expect(other[key], `${name} ${key} is still English`).not.toBe(enMap[key]);
      }
    }
  });

  it("keeps the index meta title and description within search-result lengths (in code points)", () => {
    for (const [name, map] of [
      ["en", en],
      ["hi", hi],
      ["te", te],
    ] as const) {
      expect([...map["index.meta.title"]].length, `${name} index.meta.title`).toBeLessThanOrEqual(50);
      expect([...map["index.meta.description"]].length, `${name} index.meta.description`).toBeLessThanOrEqual(158);
    }
  });

  it("keeps the English text the existing pages and their end-to-end test use", () => {
    expect(en["note.title"]).toBe("Practice only: this is not the official trade test and gives no certificate.");
    expect(en["quiz.score"]).toBe("You scored {correct} out of {total}");
    expect(en["next.book"]).toBe("Book a trade test");
    expect(en["next.sendCv"]).toBe("Send your CV, free");
    expect(en["quiz.heading"]).toBe("Questions");
    expect(en["quiz.submit"]).toBe("Check my answers");
    expect(en["quiz.progress"]).toBe("{answered} of {total} answered");
    expect(en["index.title"]).toBe("Practise for your trade test");
    expect(en["quiz.shareSr"]).toBe(" on WhatsApp (opens WhatsApp)");
  });

  it("builds plain-string labels from keys that exist", () => {
    const used: string[] = [];
    const t = (key: string) => {
      used.push(key);
      return `<${key}>`;
    };
    const quiz = practiceQuizLabels(t, { title: "T", shareUrl: "https://example.test/x" });
    const values = [...leaves(quiz), ...leaves(practiceNoteLabels(t)), ...leaves(practiceNextStepLabels(t))];
    for (const key of used) expect(Object.keys(en), key).toContain(key);
    for (const value of values) expect(typeof value).toBe("string");
    expect(quiz.band["80-100"]).toBe("<quiz.band.high>");
  });

  it("fills the title, brand and link on the server and leaves the score for the browser", () => {
    const url = "https://example.test/practice-tests/welder";
    const english = practiceQuizLabels(practiceTranslator("en"), { title: "Welder practice test", shareUrl: url });
    expect(english.shareText).toBe(`I scored {correct}/{total} on the Welder practice test at Venkat Sai Global.\nTry it free: ${url}`);
    expect(practiceShareText(english.shareText, { correct: 9, total: 12 })).toBe(`I scored 9/12 on the Welder practice test at Venkat Sai Global.\nTry it free: ${url}`);

    const telugu = practiceQuizLabels(practiceTranslator("te"), { title: "వెల్డర్ ప్రాక్టీస్ టెస్ట్", shareUrl: `${url}?lang=te` });
    expect(placeholders(telugu.shareText)).toEqual(["correct", "total"]);
    expect(telugu.shareText).toContain("వెల్డర్ ప్రాక్టీస్ టెస్ట్");
    expect(telugu.shareText).toContain(`${url}?lang=te`);
    expect(telugu.progress).toBe(te["quiz.progress"]);
  });

  it("translates with placeholders and falls back to English for a missing key", () => {
    expect(practiceTranslator("en")("test.count", { count: 12 })).toBe("12 questions");
    expect(practiceTranslator("hi")("test.count", { count: 12 })).toBe(hi["test.count"].replace("{count}", "12"));
    expect(practiceTranslator("te")("no.such.key")).toBe("no.such.key");
  });
});

describe("practice language", () => {
  beforeEach(() => {
    cookieJar.clear();
    on.clear();
  });

  it("takes a valid ?lang first, then the saved language, then English", () => {
    expect(pickPracticeLocale("te", "en")).toEqual({ requested: "te", locale: "te", explicit: true });
    expect(pickPracticeLocale("ar", "te")).toEqual({ requested: "ar", locale: "en", explicit: true });
    expect(pickPracticeLocale(undefined, "te")).toEqual({ requested: "te", locale: "te", explicit: false });
    expect(pickPracticeLocale(undefined, "or")).toEqual({ requested: "or", locale: "en", explicit: false });
    expect(pickPracticeLocale("xx", "hi")).toEqual({ requested: "hi", locale: "hi", explicit: false });
    expect(pickPracticeLocale(["hi", "te"], "en")).toEqual({ requested: "hi", locale: "hi", explicit: true });
  });

  it("uses the saved language from the cookies while the switch is on", async () => {
    on.add("site.practice_tests_languages");
    cookieJar.set("vsg_locale", "te");
    expect(await resolvePracticeLanguage(undefined)).toEqual({ requested: "te", locale: "te", explicit: false, enabled: true });
    expect(await resolvePracticeLanguage("en")).toEqual({ requested: "en", locale: "en", explicit: true, enabled: true });
    cookieJar.set("vsg_public_locale", "or");
    expect(await resolvePracticeLanguage(undefined)).toEqual({ requested: "or", locale: "en", explicit: false, enabled: true });
  });

  it("is English while the switch is off, whatever the link or cookie says", async () => {
    cookieJar.set("vsg_locale", "te");
    expect(await resolvePracticeLanguage("te")).toEqual({ requested: "en", locale: "en", explicit: false, enabled: false });
  });
});
