import { describe, expect, it, vi } from "vitest";

import en from "@/i18n/messages/en/checkin.json";
import hi from "@/i18n/messages/hi/checkin.json";
import te from "@/i18n/messages/te/checkin.json";
import { checkinFormLabels, checkinTranslator, contractPromptLabels, getCheckinT, resolveCheckinLocale } from "@/modules/checkins/i18n";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "vsg_locale" ? { name, value: "hi" } : undefined) }),
}));

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

/** Every string inside a labels object (nested), so the test fails if a function or non-string slips in. */
function leaves(value: unknown): unknown[] {
  return value && typeof value === "object" ? Object.values(value).flatMap(leaves) : [value];
}

describe("checkin catalogue", () => {
  it("has the same keys and placeholders in en, hi and te, and no empty strings", () => {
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
      }
    }
  });

  it("builds plain-string labels from keys that exist", () => {
    const used: string[] = [];
    const t = (key: string) => {
      used.push(key);
      return `<${key}>`;
    };
    const form = checkinFormLabels(t);
    const prompt = contractPromptLabels(t);
    for (const key of used) expect(Object.keys(en), key).toContain(key);
    for (const value of [...leaves(form), ...leaves(prompt)]) expect(typeof value).toBe("string");
    expect(form.contract.notSure).toBe("<contract.notSure>");
    expect(prompt.send).toBe("<portal.send>");
  });

  it("picks the language: a valid ?lang first, then the saved one", async () => {
    expect(resolveCheckinLocale("te", "en")).toBe("te");
    expect(resolveCheckinLocale("ar", "hi")).toBe("hi");
    expect(resolveCheckinLocale(["hi", "te"], "en")).toBe("hi");
    expect(resolveCheckinLocale(undefined, "te")).toBe("te");
    expect((await getCheckinT("te")).locale).toBe("te");
    expect((await getCheckinT()).locale).toBe("hi");
    expect((await getCheckinT("xx")).locale).toBe("hi");
  });

  it("translates with placeholders and falls back to English", () => {
    expect(checkinTranslator("en")("hello", { name: "Ravi" })).toBe("Hello Ravi");
    expect(checkinTranslator("te")("contract.question")).toBe(te["contract.question"]);
    expect(checkinTranslator("hi")("intro", { days: 7, count: 4 })).toContain("4");
  });
});
