import { describe, expect, it } from "vitest";

import { BEFORE_YOU_FLY, BEFORE_YOU_FLY_COUNTRY_SECTIONS } from "./content/before-you-fly";
import { COUNTRIES, GULF_SLUGS } from "./registry";

const allText = [BEFORE_YOU_FLY.title, BEFORE_YOU_FLY.metaDescription, ...BEFORE_YOU_FLY.intro, ...BEFORE_YOU_FLY.steps.flatMap((s) => [s.heading, ...s.paragraphs, ...(s.bullets ?? [])]), ...BEFORE_YOU_FLY.faqs.flatMap((f) => [f.question, f.answer])].join("\n");

describe("before you fly checklist", () => {
  it("fits search result limits", () => {
    expect(BEFORE_YOU_FLY.title.length).toBeLessThanOrEqual(50);
    expect(BEFORE_YOU_FLY.metaDescription.length).toBeLessThanOrEqual(158);
  });

  it("follows the content rules", () => {
    expect(allText).toContain("Venkat Sai never charges candidates a placement fee");
    expect(allText).not.toMatch(/\b(best|No\. ?1|guarantee[ds]?|100%)\b/i);
    // Money always names its currency.
    expect(allText).not.toMatch(/₹|\bRs\.?\s/);
  });

  it("cites a source for every legal or process step", () => {
    for (const s of BEFORE_YOU_FLY.steps) {
      if (/emigration|insurance|orientation|fake agents|say yes|documents|first weeks/i.test(s.heading)) expect(s.sources?.length, s.heading).toBeGreaterThan(0);
    }
    for (const h of BEFORE_YOU_FLY.helpLines) expect(h.source.url).toMatch(/^https:\/\//);
  });

  it("finds the pre-travel sections on every Gulf country page", () => {
    for (const c of COUNTRIES.filter((x) => GULF_SLUGS.has(x.slug))) {
      expect(c.sections.filter((s) => BEFORE_YOU_FLY_COUNTRY_SECTIONS.test(s.heading)).length, c.slug).toBeGreaterThanOrEqual(2);
    }
  });
});
