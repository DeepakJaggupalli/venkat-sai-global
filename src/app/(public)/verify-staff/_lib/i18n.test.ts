import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/i18n/messages/en/staff-check.json";
import hi from "@/i18n/messages/hi/staff-check.json";
import te from "@/i18n/messages/te/staff-check.json";
import safetyEn from "@/i18n/messages/en/public-safety.json";
import { FRAUD_REPORT_KINDS } from "@/modules/staff-check/rules";

import { canonicalVerifyStaffPath, staffCheckT } from "./i18n";
import { checkFormLabels, reportFormLabels } from "./labels";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const enMap: Record<string, string> = en;
const safetyMap: Record<string, string> = safetyEn;

/**
 * Every literal key passed to t("…") or tSafety("…") in the page, its components, the /safe-recruitment callout and the
 * People Portal sourcing partner card (src/components/partner-trust).
 */
function sourceKeys(): { t: string[]; tSafety: string[] } {
  const root = path.resolve(__dirname, "..");
  const files = [
    ...readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"))
      .map((f) => path.join(root, f)),
    path.resolve(__dirname, "../../../../components/public/staff-check-callout.tsx"),
    path.resolve(__dirname, "../../../../components/partner-trust/partner-safety-card.tsx"),
  ];
  const t = new Set<string>();
  const tSafety = new Set<string>();
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/\bt\("([\w.]+)"/g)) t.add(m[1]!);
    for (const m of text.matchAll(/\btSafety\("([\w.]+)"/g)) tSafety.add(m[1]!);
  }
  return { t: [...t], tSafety: [...tSafety] };
}

describe("staff-check catalogue", () => {
  it("has the same keys and placeholders in en, hi and te, and no empty strings", () => {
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
      }
    }
  });

  it("has a label for every report kind", () => {
    for (const kind of FRAUD_REPORT_KINDS) expect(enMap[`kind.${kind}`], kind).toBeTruthy();
  });

  it("only uses keys that exist", () => {
    const used: string[] = [];
    const usedSafety: string[] = [];
    const t = (key: string) => {
      used.push(key);
      return `<${key}>`;
    };
    const tSafety = (key: string) => {
      usedSafety.push(key);
      return `<${key}>`;
    };
    checkFormLabels(t);
    checkFormLabels(t, { partnerTrust: true });
    reportFormLabels(t, tSafety, { keepDays: 365 });
    reportFormLabels(t, tSafety, { keepDays: 365, partnerTrust: true });
    const source = sourceKeys();
    expect(source.t.length).toBeGreaterThan(10);
    for (const key of [...used, ...source.t]) expect(Object.keys(enMap), key).toContain(key);
    for (const key of [...usedSafety, ...source.tSafety]) expect(Object.keys(safetyMap), key).toContain(key);
  });

  it("offers the partner report kind only while sourcing partner trust is on", () => {
    const t = (key: string) => key;
    const kinds = (partnerTrust: boolean) => reportFormLabels(t, t, { keepDays: 365, partnerTrust }).kinds.map((k) => k.value);
    expect(kinds(true)).toContain("partner_asked_money");
    expect(kinds(false)).not.toContain("partner_asked_money");
    expect(kinds(false)).toHaveLength(FRAUD_REPORT_KINDS.length - 1);
    expect(checkFormLabels(t).partnerHint).toBeUndefined();
    expect(checkFormLabels(t, { partnerTrust: true }).partnerHint).toBe("check.partnerHint");
  });

  it("translates in the chosen language with English as the fallback", () => {
    expect(staffCheckT("te").t("hero.title")).toBe(te["hero.title"]);
    expect(staffCheckT("hi").t("not.a.key")).toBe("not.a.key");
    expect(staffCheckT("en").t("hero.title")).toBe(en["hero.title"]);
  });

  it("uses the bare path as the English canonical address", () => {
    expect(canonicalVerifyStaffPath("en")).toBe("/verify-staff");
    expect(canonicalVerifyStaffPath("hi")).toBe("/verify-staff?lang=hi");
  });
});
