import { describe, expect, it } from "vitest";

import { PREP_GUIDE_TEXT } from "./english";
import { prepGuideSheetRows } from "./sheet";
import { stringLeaves } from "./test-fixtures";
import { PREP_GUIDE_TE } from "./translations/te";

describe("prep guide review sheet rows", () => {
  const leaves = stringLeaves(PREP_GUIDE_TEXT);

  it("cover every English string exactly once, keyed by its path", () => {
    const rows = prepGuideSheetRows(PREP_GUIDE_TEXT, null);
    expect(rows).toHaveLength(leaves.length);
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
    expect(Object.fromEntries(rows.map((r) => [r.key, r.english]))).toEqual(Object.fromEntries(leaves));
    for (const r of rows) expect(r.part.trim().length, r.key).toBeGreaterThan(0);
  });

  it("put what workers never pay for first, then the safety basics", () => {
    const sections = [...new Set(prepGuideSheetRows(PREP_GUIDE_TEXT, null).flatMap((r) => (r.key.startsWith("sections.") ? [r.key.split(".")[1]] : [])))];
    expect(sections.slice(0, 2)).toEqual(["never-pay", "safety"]);
    expect(prepGuideSheetRows(PREP_GUIDE_TEXT, null)[0]).toMatchObject({ key: "sections.never-pay.heading", part: "What you never pay for: heading" });
  });

  it("leave the translated column empty without a translation, and fill it from the same path with one", () => {
    expect(prepGuideSheetRows(PREP_GUIDE_TEXT, null).every((r) => r.translated === null)).toBe(true);
    const telugu = new Map(stringLeaves(PREP_GUIDE_TE.text));
    for (const r of prepGuideSheetRows(PREP_GUIDE_TEXT, PREP_GUIDE_TE.text)) expect(r.translated, r.key).toBe(telugu.get(r.key));
  });

  it("list the terms and placeholders to keep in English letters", () => {
    const rows = prepGuideSheetRows(PREP_GUIDE_TEXT, null);
    const byKey = new Map(rows.map((r) => [r.key, r]));
    expect(byKey.get("sections.safety.items.0")?.keepLatin).toEqual(["PPE"]);
    expect(byKey.get("sections.safety.items.2")?.keepLatin).toEqual(["LOTO"]);
    expect(byKey.get("labels.checked")?.keepLatin).toEqual(["{date}"]);
    expect(byKey.get("sections.after.items.1")?.keepLatin).toEqual(["ECR", "eMigrate", "UAE"]);
    const ppeRows = new Set(rows.filter((r) => r.keepLatin.includes("PPE")).map((r) => r.key));
    expect(ppeRows).toEqual(new Set(leaves.filter(([, text]) => /\bPPE\b/.test(text)).map(([key]) => key)));
  });
});
