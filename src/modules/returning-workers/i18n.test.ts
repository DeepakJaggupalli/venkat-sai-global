import { describe, expect, it } from "vitest";

import en from "@/i18n/messages/en/worker-return.json";
import hi from "@/i18n/messages/hi/worker-return.json";
import te from "@/i18n/messages/te/worker-return.json";

import { nextJobFormLabels, translateWorkerResult, withdrawLabels } from "@/components/returning-workers/labels";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const enMap: Record<string, string> = en;

/** A translator that records the keys it was asked for and returns them in brackets. */
function recorder() {
  const used: string[] = [];
  const t = (key: string) => {
    used.push(key);
    return `<${key}>`;
  };
  return { t, used };
}

describe("worker-return catalogue", () => {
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

  it("makes no promises and asks for no money (English copy)", () => {
    for (const [key, text] of Object.entries(enMap)) {
      expect(text, key).not.toMatch(/guarantee|\bpay us\b|registration fee|placement fee|deposit/i);
    }
    expect(enMap["form.free"]).toBe("We never charge you for a job.");
  });

  it("has every message the forms and the result translation use", () => {
    const { t, used } = recorder();
    nextJobFormLabels(t);
    withdrawLabels(t);
    for (const code of ["rate_limited", "not_found", "new_journey", "nothing_open", "feature_off", "minor", "age_confirmation_required", "guardian_consent_required", "invalid_date", "unknown"]) {
      translateWorkerResult({ ok: false, error: "x", code }, t);
    }
    for (const field of ["situation", "returnedOn", "availableFrom", "contractEndsOn", "countries", "trade", "note"]) t(`errors.${field}`);
    expect(used.length).toBeGreaterThan(30);
    for (const key of used) expect(Object.keys(enMap), key).toContain(key);
  });
});

describe("translateWorkerResult", () => {
  const { t } = recorder();

  it("passes successes through", () => {
    const ok = { ok: true as const, data: { status: "available" } };
    expect(translateWorkerResult(ok, t)).toBe(ok);
  });

  it("translates codes and folds nested field paths", () => {
    expect(translateWorkerResult({ ok: false, error: "Too many", code: "rate_limited" }, t)).toEqual({ ok: false, error: "<errors.tooMany>", code: "rate_limited", fieldErrors: undefined });
    expect(
      translateWorkerResult({ ok: false, error: "Check the form", code: "validation", fieldErrors: { "trades.1": ["errors.trade"], trades: ["errors.trade"], availableFrom: ["errors.availableFrom"] } }, t),
    ).toEqual({ ok: false, error: "<errors.fix>", code: "validation", fieldErrors: { trades: ["<errors.trade>"], availableFrom: ["<errors.availableFrom>"] } });
  });

  it("never lets English through for an unknown failure", () => {
    expect(translateWorkerResult({ ok: false, error: "Database exploded" }, t)).toMatchObject({ ok: false, error: "<errors.generic>" });
  });
});
