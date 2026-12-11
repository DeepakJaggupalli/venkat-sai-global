import { describe, expect, it, vi } from "vitest";

import { CHECKIN_ERROR_CODES } from "@/components/checkins/labels";
import en from "@/i18n/messages/en/worker-salary.json";
import hi from "@/i18n/messages/hi/worker-salary.json";
import te from "@/i18n/messages/te/worker-salary.json";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

import { salaryFormLabels, salaryQuestionLabels, salaryTranslator } from "./i18n";
import { monthLabel } from "./rules";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const enMap: Record<string, string> = en;

/** Every value inside a labels object (nested), so the test fails if a function or non-string slips in. */
function leaves(value: unknown): unknown[] {
  return value && typeof value === "object" ? Object.values(value).flatMap(leaves) : [value];
}

/** A translator that records the keys it was asked for and returns them in brackets. */
function recorder() {
  const used: string[] = [];
  const t = (key: string) => {
    used.push(key);
    return `<${key}>`;
  };
  return { t, used };
}

describe("worker-salary catalogue", () => {
  it("has the same keys and placeholders in en, hi and te, translated, never empty and without exclamation marks", () => {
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
        if (name !== "en") expect(other[key], `${name} ${key} is still English`).not.toBe(enMap[key]);
      }
    }
  });

  it("never asks for amounts or money and makes no promises (English copy)", () => {
    for (const [key, text] of Object.entries(enMap)) {
      expect(text, key).not.toMatch(/guarantee|\bpay us\b|registration fee|placement fee|deposit|₹|\binr\b/i);
    }
    expect(enMap.commentHint).toBe("Please do not write amounts, bank or card details.");
  });

  it("has every message the form labels use, and an error for every check-in error code", () => {
    const { t, used } = recorder();
    salaryFormLabels(t, "M");
    salaryFormLabels(t, "M", { portal: true });
    for (const code of [...CHECKIN_ERROR_CODES, "generic"]) expect(used, code).toContain(`error.${code}`);
    for (const key of used) expect(Object.keys(enMap), key).toContain(key);
  });

  it("fills the month into the question and the already-answered line", () => {
    for (const locale of ["en", "hi", "te"] as const) {
      const t = salaryTranslator(locale);
      const month = monthLabel("2026-11-01", locale);
      const labels = salaryFormLabels(t, month, { portal: true });
      expect(labels.question.question, locale).toContain(month);
      expect(labels.done.already, locale).toContain(month);
      expect(labels.send, locale).toBe((locale === "en" ? en : locale === "hi" ? hi : te)["portal.send"]);
      for (const leaf of leaves(labels)) {
        expect(typeof leaf, locale).toBe("string");
        expect(leaf as string, locale).not.toMatch(/\{\w+\}/);
      }
    }
    expect(salaryQuestionLabels(salaryTranslator("en"), "November 2026").question).toBe("Did you receive your full salary for November 2026 on time?");
    expect(salaryFormLabels(salaryTranslator("en"), "November 2026").send).toBe("Send");
  });
});
