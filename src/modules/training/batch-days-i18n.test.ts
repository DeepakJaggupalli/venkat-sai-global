import { describe, expect, it } from "vitest";

import en from "@/i18n/messages/en/talent-training.json";
import hi from "@/i18n/messages/hi/talent-training.json";
import te from "@/i18n/messages/te/talent-training.json";
import { ISSUED_DOCUMENT_KINDS } from "@/modules/documents/content";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const batchDayKeys = (map: Record<string, string>) => Object.keys(map).filter((k) => k.startsWith("batchDays.")).sort();

describe("talent-training batchDays keys", () => {
  const enMap: Record<string, string> = en;

  it("exist in en, hi and te with the same placeholders, translated and never empty", () => {
    const keys = batchDayKeys(enMap);
    expect(keys.length).toBeGreaterThan(25);
    for (const [name, map] of [
      ["hi", hi],
      ["te", te],
    ] as const) {
      const other: Record<string, string> = map;
      expect(batchDayKeys(other), name).toEqual(keys);
      for (const key of keys) {
        expect(other[key]!.trim(), `${name} ${key}`).not.toBe("");
        expect(placeholders(other[key]!), `${name} ${key}`).toEqual(placeholders(enMap[key]!));
        expect(other[key], `${name} ${key} is untranslated`).not.toBe(enMap[key]);
      }
    }
  });

  it("covers every day status the panel shows", () => {
    for (const s of ["present", "late", "absent", "excused", "unmarked"]) expect(enMap[`batchDays.status.${s}`]).toBeTruthy();
  });

  it("names every document kind on the trainee's certificates page in en, hi and te", () => {
    for (const [name, map] of [
      ["en", en],
      ["hi", hi],
      ["te", te],
    ] as const) {
      const messages: Record<string, string> = map;
      for (const kind of ISSUED_DOCUMENT_KINDS) expect(messages[`documents.kind.${kind}`]?.trim(), `${name} documents.kind.${kind}`).toBeTruthy();
    }
  });
});
