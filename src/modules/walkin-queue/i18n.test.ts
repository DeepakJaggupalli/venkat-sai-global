import { describe, expect, it, vi } from "vitest";

import { DOOR_ERROR_CODES } from "@/components/walkin-queue/labels";
import en from "@/i18n/messages/en/walkin-queue.json";
import hi from "@/i18n/messages/hi/walkin-queue.json";
import te from "@/i18n/messages/te/walkin-queue.json";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

import { displayLabels, doorFormLabels, posterLines, queueTranslator, ticketLabels } from "./i18n";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const enMap: Record<string, string> = en;

function leaves(value: unknown): unknown[] {
  return value && typeof value === "object" ? Object.values(value).flatMap(leaves) : [value];
}

function recorder() {
  const used: string[] = [];
  const t = (key: string) => {
    used.push(key);
    return `<${key}>`;
  };
  return { t, used };
}

/** Keys the pages read directly (the rest go through the label builders below). */
const PAGE_KEYS = [
  "language",
  "door.eyebrow",
  "door.title",
  "door.intro",
  "door.privacy",
  "door.privacyLink",
  "door.closed",
  "ticket.title",
  "ticket.hello",
  "ticket.booked",
  "ticket.walkin",
  "ticket.whileYouWait",
  "ticket.prepare",
  "ticket.offerCheck",
  "ticket.reportMoney",
  "ticket.noFees",
];

describe("walkin-queue catalogue", () => {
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

  it("makes no promises about waiting times and never asks for money (English copy)", () => {
    for (const [key, text] of Object.entries(enMap)) {
      expect(text, key).not.toMatch(/guarantee|minutes|registration fee|deposit|₹|\binr\b|pay us/i);
    }
    expect(enMap["display.noFees"]).toBe("Venkat Sai Global never charges candidates for a job or placement.");
    expect(enMap["ticket.noFees"]).toBe(enMap["display.noFees"]);
  });

  it("uses every key, and every key the labels use exists", () => {
    const { t, used } = recorder();
    doorFormLabels(t);
    ticketLabels(t);
    for (const code of [...DOOR_ERROR_CODES, "generic"] as const) expect(doorFormLabels(t).errors[code], code).toMatch(/^<door\./);
    const all = new Set([...used, ...PAGE_KEYS]);
    for (const key of all) expect(Object.keys(enMap), key).toContain(key);
    const displayAndPoster = Object.keys(enMap).filter((k) => k.startsWith("display.") || k.startsWith("poster."));
    expect(Object.keys(enMap).filter((k) => !all.has(k) && !displayAndPoster.includes(k))).toEqual([]);
  });

  it("gives the display its words in all three languages and the poster its three lines", () => {
    const labels = displayLabels();
    expect(labels.en.nowServing).toBe("Now serving");
    expect(labels.hi.nowServing).toBe(hi["display.nowServing"]);
    expect(labels.te.nowServing).toBe(te["display.nowServing"]);
    for (const leaf of leaves(labels)) expect(typeof leaf).toBe("string");
    expect(Object.keys(labels.en).sort()).toEqual(
      Object.keys(enMap)
        .filter((k) => k.startsWith("display."))
        .map((k) => k.slice("display.".length))
        .sort(),
    );
    expect(posterLines().map((l) => l.locale)).toEqual(["en", "hi", "te"]);
    expect(posterLines()[2]!.scan).toBe(te["poster.scan"]);
  });

  it("picks the plural and fills placeholders in each language", () => {
    expect(queueTranslator("en")("ticket.ahead", { count: 1 })).toBe("1 person before you");
    expect(queueTranslator("en")("ticket.ahead", { count: 3 })).toBe("3 people before you");
    expect(queueTranslator("te")("ticket.hello", { name: "రవి" })).toContain("రవి");
    expect(queueTranslator("hi")("door.privacy", { days: 30 })).toContain("30");
  });
});
