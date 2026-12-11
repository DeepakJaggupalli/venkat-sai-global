import { describe, expect, it } from "vitest";

import { WHATSAPP_BUILT_IN_TEMPLATES } from "@/db/schema/whatsapp-messages";
import en from "@/i18n/messages/en/worker-whatsapp.json";
import hi from "@/i18n/messages/hi/worker-whatsapp.json";
import te from "@/i18n/messages/te/worker-whatsapp.json";

import { BUILT_IN_META, PERSON_PLACEHOLDERS, placeholdersIn, unknownPlaceholders } from "./rules";

const enMap: Record<string, string> = en;
const CATALOGUES = [
  ["en", en],
  ["hi", hi],
  ["te", te],
] as const;

describe("worker-whatsapp catalogue", () => {
  it("has the same keys and placeholders in en, hi and te, with no empty texts", () => {
    for (const [name, map] of CATALOGUES) {
      const other: Record<string, string> = map;
      expect(Object.keys(other).sort(), name).toEqual(Object.keys(enMap).sort());
      for (const key of Object.keys(enMap)) {
        expect(placeholdersIn(other[key]!).sort(), `${name} ${key}`).toEqual(placeholdersIn(enMap[key]!).sort());
        expect(other[key]!.trim().length, `${name} ${key}`).toBeGreaterThan(0);
        expect(unknownPlaceholders(other[key]!), `${name} ${key}`).toEqual([]);
      }
    }
  });

  it("has one text for every standard template and nothing else", () => {
    const builtIn = Object.keys(enMap)
      .filter((k) => k.startsWith("builtin."))
      .map((k) => k.slice("builtin.".length))
      .sort();
    expect(builtIn).toEqual([...WHATSAPP_BUILT_IN_TEMPLATES].sort());
    expect(Object.keys(BUILT_IN_META).sort()).toEqual(builtIn);
    expect(Object.keys(enMap).filter((k) => !k.startsWith("builtin."))).toEqual(["footer.stop"]);
  });

  it("keeps the STOP line fixed: no placeholders", () => {
    for (const [name, map] of CATALOGUES) expect(placeholdersIn(map["footer.stop"]), name).toEqual([]);
    expect(en["footer.stop"]).toMatch(/STOP/);
  });

  it("has at most one person placeholder per line besides the name, so a missing value drops only its own line", () => {
    for (const key of WHATSAPP_BUILT_IN_TEMPLATES) {
      for (const line of enMap[`builtin.${key}`]!.split("\n")) {
        const person = placeholdersIn(line).filter((p) => p !== "name" && (PERSON_PLACEHOLDERS as readonly string[]).includes(p));
        expect(person.length, `${key}: ${line}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it("asks for no money and promises nothing (English)", () => {
    for (const [key, text] of Object.entries(enMap)) {
      expect(text, key).not.toMatch(/₹|\bINR\b|\bRs\.?\s?\d|\$\s?\d/);
      expect(text, key).not.toMatch(/\b(pay|fee|fees|deposit|guarantee|guaranteed)\b/i);
    }
    expect(enMap["builtin.job_alert"]).toMatch(/never charge workers/);
  });
});
