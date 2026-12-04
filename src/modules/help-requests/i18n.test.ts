import { describe, expect, it } from "vitest";

import { HELP_REQUEST_WORKER_KINDS } from "@/db/schema/help-requests";
import en from "@/i18n/messages/en/worker-help.json";
import hi from "@/i18n/messages/hi/worker-help.json";
import te from "@/i18n/messages/te/worker-help.json";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("worker-help catalogue", () => {
  const enMap = en as Record<string, string>;

  it("has the same keys and placeholders in English, Hindi and Telugu", () => {
    for (const [name, catalogue] of [
      ["hi", hi],
      ["te", te],
    ] as const) {
      const map = catalogue as Record<string, string>;
      expect(Object.keys(map).sort(), name).toEqual(Object.keys(enMap).sort());
      for (const key of Object.keys(enMap)) {
        expect(placeholders(map[key]!), `${name} ${key}`).toEqual(placeholders(enMap[key]!));
        expect(map[key]!.trim().length, `${name} ${key}`).toBeGreaterThan(0);
      }
    }
  });

  it("leaves no English words in the Hindi and Telugu texts", () => {
    for (const [name, catalogue] of [
      ["hi", hi],
      ["te", te],
    ] as const) {
      for (const [key, text] of Object.entries(catalogue as Record<string, string>)) expect(text.replace(/\{\w+\}/g, ""), `${name} ${key}`).not.toMatch(/[A-Za-z]/);
    }
  });

  it("labels every problem a worker can choose", () => {
    for (const kind of HELP_REQUEST_WORKER_KINDS) expect(enMap, kind).toHaveProperty(`kind.${kind}`);
  });

  it("never promises a response time or asks for money", () => {
    for (const text of Object.values(enMap)) {
      expect(text).not.toMatch(/within \d|\d+ (minutes|hours)|guarantee|fee|pay us/i);
      expect(text).not.toMatch(/!/);
    }
  });
});
