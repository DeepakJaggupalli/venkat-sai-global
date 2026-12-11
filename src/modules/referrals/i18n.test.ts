import { describe, expect, it, vi } from "vitest";

import en from "@/i18n/messages/en/worker-refer.json";
import hi from "@/i18n/messages/hi/worker-refer.json";
import te from "@/i18n/messages/te/worker-refer.json";
import commonEn from "@/i18n/messages/en/common.json";
import commonHi from "@/i18n/messages/hi/common.json";
import commonTe from "@/i18n/messages/te/common.json";
import { WORKER_REFER_ERROR_CODES } from "@/components/referrals/labels";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

import { getLinkLabels, referTranslator, shareHref, shareText } from "./i18n";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const enMap: Record<string, string> = en;

function leaves(value: unknown): unknown[] {
  return value && typeof value === "object" ? Object.values(value).flatMap(leaves) : [value];
}

describe("worker-refer catalogue", () => {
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

  it("never mentions rewards, money for the worker or fees (English copy)", () => {
    for (const [key, text] of Object.entries(enMap)) {
      expect(text, key).not.toMatch(/reward|bonus|commission|earn|cash|₹|\binr\b|guarantee|registration fee|placement fee|deposit/i);
    }
    expect(enMap["page.free"]).toMatch(/never pay/);
  });

  it("has the People Portal menu label in every language", () => {
    for (const map of [commonEn, commonHi, commonTe] as Record<string, string>[]) expect(map["nav.referFriend"]?.trim()).toBeTruthy();
  });

  it("has a message for every error code and every label the forms use", () => {
    for (const locale of ["en", "hi", "te"] as const) {
      const labels = getLinkLabels(referTranslator(locale), { checkin: true });
      for (const code of [...WORKER_REFER_ERROR_CODES, "generic"] as const) expect(labels.errors[code], `${locale} ${code}`).not.toMatch(/^error\./);
      for (const leaf of leaves(labels)) {
        expect(typeof leaf, locale).toBe("string");
        expect(leaf as string, locale).not.toMatch(/^[a-z]+\.[a-zA-Z_.]+$/);
      }
      // Only the code placeholder is left for the client to fill in.
      expect(labels.share.code, locale).toContain("{code}");
    }
    expect(getLinkLabels(referTranslator("en")).button).toBe("Get my link");
    expect(getLinkLabels(referTranslator("en"), { checkin: true }).button).toBe("Get my referral link");
  });

  it("builds the share text in the worker's language with the link last", () => {
    const url = "https://example.test/r/7KQ2MX";
    for (const locale of ["en", "hi", "te"] as const) {
      const text = shareText(referTranslator(locale), url);
      expect(text.endsWith(url), locale).toBe(true);
      expect(decodeURIComponent(shareHref(referTranslator(locale), url).replace("https://wa.me/?text=", ""))).toBe(text);
    }
    expect(shareText(referTranslator("en"), url)).toContain("Applying is free");
  });

  it("uses the plural forms for counts", () => {
    const t = referTranslator("en");
    expect(t("list.count", { count: 1 })).toBe("1 friend applied through your link");
    expect(t("list.count", { count: 3 })).toBe("3 friends applied through your link");
  });
});
