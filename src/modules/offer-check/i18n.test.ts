import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import en from "@/i18n/messages/en/offer-check.json";
import hi from "@/i18n/messages/hi/offer-check.json";
import te from "@/i18n/messages/te/offer-check.json";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

import { canonicalOfferCheckPath, checkerLabels, offerCheckT } from "./i18n";
import { OFFER_FLAG_KEYS, OFFER_ITEM_KEYS, OFFER_LINK_KEYS } from "./rules";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const enMap: Record<string, string> = en;

/** Every value inside a labels object (nested), so the test fails if a function or non-string slips in. */
function leaves(value: unknown): unknown[] {
  return value && typeof value === "object" ? Object.values(value).flatMap(leaves) : [value];
}

/** Every literal key passed to t("…") in the page and the /safe-recruitment callout. */
function sourceKeys(): string[] {
  const root = path.resolve(__dirname, "../../..");
  const files = [
    ...readdirSync(path.join(root, "src/app/(public)/check-my-offer"), { encoding: "utf8" })
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => path.join(root, "src/app/(public)/check-my-offer", f)),
    path.join(root, "src/components/public/offer-check/offer-check-callout.tsx"),
  ];
  const keys = new Set<string>();
  for (const file of files) for (const m of readFileSync(file, "utf8").matchAll(/\bt\("([\w.]+)"/g)) keys.add(m[1]!);
  return [...keys];
}

describe("offer-check catalogue", () => {
  it("has the same keys and placeholders in en, hi and te, translated and never empty", () => {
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
      }
    }
  });

  it("has a label, hint and question for every offer point, and three texts for every warning sign and link", () => {
    for (const k of OFFER_ITEM_KEYS) for (const key of [`item.${k}.label`, `item.${k}.hint`, `ask.${k}`]) expect(enMap[key], key).toBeTruthy();
    for (const k of OFFER_FLAG_KEYS) for (const key of [`flag.${k}.question`, `flag.${k}.why`, `flag.${k}.do`]) expect(enMap[key], key).toBeTruthy();
    for (const k of OFFER_LINK_KEYS) expect(enMap[`link.${k}`], k).toBeTruthy();
  });

  it("makes no promises and never asks for money (English copy)", () => {
    for (const [key, text] of Object.entries(enMap)) expect(text, key).not.toMatch(/guarantee|\bpay us\b|registration fee|placement fee|deposit|100% safe/i);
    expect(enMap["result.notGuarantee"]).toContain("does not prove");
  });

  it("builds every client label from keys that exist, as plain strings", () => {
    const used: string[] = [];
    const t = (key: string) => {
      used.push(key);
      return `<${key}>`;
    };
    const labels = checkerLabels(t, { keepDays: 180 });
    for (const value of leaves(labels)) expect(typeof value).toBe("string");
    for (const key of [...used, ...sourceKeys(), ...OFFER_LINK_KEYS.map((k) => `link.${k}`)]) expect(Object.keys(enMap), key).toContain(key);
    expect(sourceKeys().length).toBeGreaterThan(10);
    expect(labels.result.askGeneral).toHaveLength(5);
  });

  it("translates in the chosen language with English as the fallback", () => {
    expect(offerCheckT("te")("hero.title")).toBe(te["hero.title"]);
    expect(offerCheckT("hi")("send.keepNote", { days: 180 })).toContain("180");
    expect(offerCheckT("hi")("not.a.key")).toBe("not.a.key");
  });

  it("uses the bare path as the English canonical address", () => {
    expect(canonicalOfferCheckPath("en")).toBe("/check-my-offer");
    expect(canonicalOfferCheckPath("te")).toBe("/check-my-offer?lang=te");
  });
});
