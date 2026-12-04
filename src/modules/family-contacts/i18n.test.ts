import { describe, expect, it } from "vitest";

import en from "@/i18n/messages/en/worker-family.json";
import hi from "@/i18n/messages/hi/worker-family.json";
import te from "@/i18n/messages/te/worker-family.json";

import { familyFormLabels, familyFormOptions, removeFamilyContactLabels } from "@/components/family/labels";

import { familyLocale, familyT, staffFamilyT } from "./i18n";
import { FAMILY_CHANNEL_VALUES, FAMILY_LANGUAGE_VALUES, FAMILY_RELATION_VALUES } from "./rules";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const enMap: Record<string, string> = en;

describe("worker-family catalogue", () => {
  it("has the same keys and placeholders in en, hi and te, no empty strings and no exclamation marks", () => {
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

  it("has a label for every relation, channel and language, and a link in every message", () => {
    for (const r of FAMILY_RELATION_VALUES) expect(enMap[`relation.${r}`], r).toBeTruthy();
    for (const c of FAMILY_CHANNEL_VALUES) expect(enMap[`channel.${c}`], c).toBeTruthy();
    for (const l of FAMILY_LANGUAGE_VALUES) expect(enMap[`language.${l}`], l).toBeTruthy();
    const messageKeys = Object.keys(enMap).filter((k) => k.startsWith("message."));
    expect(messageKeys.sort()).toEqual(["message.checkinSafe", "message.welcome"]);
    for (const key of messageKeys) expect(placeholders(enMap[key]!), key).toContain("url");
  });

  it("builds labels from keys that exist", () => {
    const used: string[] = [];
    const t = (key: string) => {
      used.push(key);
      return `<${key}>`;
    };
    familyFormLabels(t);
    familyFormOptions(t);
    removeFamilyContactLabels(t, "Lakshmi");
    expect(used.length).toBeGreaterThan(10);
    for (const key of used) expect(Object.keys(enMap), key).toContain(key);
  });

  it("translates in an explicit language and falls back", () => {
    expect(familyT("en")("relation.mother")).toBe("Mother");
    expect(familyT("te")("relation.mother")).toBe(te["relation.mother"]);
    expect(familyT("hi")("not.a.key")).toBe("not.a.key");
    expect(familyLocale("te")).toBe("te");
    expect(familyLocale("fr", "hi")).toBe("hi");
    expect(familyLocale(undefined)).toBe("en");
  });

  it("speaks about the worker on staff screens and to the worker on theirs", () => {
    const staff = staffFamilyT();
    expect(staff("errors.ownNumber")).toBe("This is the worker's own number. Add a family member's number.");
    expect(familyT("en")("errors.ownNumber")).toBe("This is your own number. Add a family member's number.");
    expect(staff("form.relation")).toBe("Relation to the worker");
    // Everything else is the catalogue's English.
    expect(staff("relation.mother")).toBe("Mother");
    expect(staff("errors.duplicate")).toBe(enMap["errors.duplicate"]);
    const labels = familyFormLabels(staff);
    expect(Object.values(labels).join(" ")).not.toMatch(/\byour?\b/i);
  });
});
