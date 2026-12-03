import { describe, expect, it } from "vitest";

import { CITIES, COUNTRIES, countryByCode, keywordMatches, LOCAL, placeBySlug, relatedTradesFor, TRADES, tradesOf } from "./registry";
import { breadcrumbJsonLd, faqJsonLd, openingsJsonLd } from "./structured-data";

describe("keyword matching", () => {
  it("matches at the start of a word only", () => {
    expect(keywordMatches("6G Welder (SMAW)", ["welder"])).toBe(true);
    expect(keywordMatches("Pipe Fitter - IBR", ["pipe fitter"])).toBe(true);
    expect(keywordMatches("Research assistant", ["arc"])).toBe(false);
    expect(keywordMatches("Welding foreman", ["weld"])).toBe(true);
    expect(keywordMatches("anything", [""])).toBe(false);
  });

  it("finds related trades from requirement lines", () => {
    const names = relatedTradesFor(["6G TIG Welder", "Pipe Fitter"]).map((t) => t.slug);
    expect(names).toContain("welder");
    expect(names.length).toBeLessThanOrEqual(3);
  });
});

describe("landing content registry", () => {
  const all = [...COUNTRIES, ...CITIES, ...TRADES, LOCAL];

  it("has unique slugs, titles and descriptions within the limits", () => {
    const titles = all.map((p) => p.title);
    const descriptions = all.map((p) => p.metaDescription);
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(descriptions).size).toBe(descriptions.length);
    for (const p of all) {
      expect(p.title.length, p.slug).toBeLessThanOrEqual(50);
      expect(p.metaDescription.length, p.slug).toBeLessThanOrEqual(158);
      expect(p.intro.length, p.slug).toBeGreaterThan(0);
      expect(p.sections.length, p.slug).toBeGreaterThan(0);
      expect(p.reviewedOn, p.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    const placeSlugs = [...COUNTRIES, ...CITIES].map((p) => p.slug);
    expect(new Set(placeSlugs).size).toBe(placeSlugs.length);
  });

  it("links only to pages that exist", () => {
    for (const c of COUNTRIES) {
      expect(countryByCode(c.countryCode)?.slug).toBe(c.slug);
      expect(tradesOf(c).length).toBeGreaterThan(0);
      for (const slug of c.commonTradeSlugs) expect(TRADES.some((t) => t.slug === slug), `${c.slug} -> ${slug}`).toBe(true);
      for (const slug of c.citySlugs ?? []) expect(CITIES.some((x) => x.slug === slug), `${c.slug} -> ${slug}`).toBe(true);
    }
    for (const city of CITIES) expect(placeBySlug(city.slug)?.country.slug).toBe(city.countrySlug);
    for (const t of TRADES) {
      expect(t.categorySlugs.length, t.slug).toBeGreaterThan(0);
      expect(t.posterKeywords.length, t.slug).toBeGreaterThan(0);
    }
  });

  it("never states salaries or guarantees", () => {
    const text = JSON.stringify(all).toLowerCase();
    expect(text).not.toMatch(/\b(guarantee[ds]?|no\.?\s*1\b|best agency|100% job)/);
    expect(text).not.toMatch(/(aed|sar|qar|kwd|omr|bhd|inr|rs\.?|₹|\$)\s?\d/);
  });

  it("marks the ECR countries", () => {
    // India's ECR list includes these destinations (eMigrate); Europe, Singapore and the rest are not on it.
    const ECR = new Set(["uae", "saudi-arabia", "qatar", "kuwait", "oman", "bahrain", "malaysia", "jordan", "iraq"]);
    for (const c of COUNTRIES) expect(c.ecr, c.slug).toBe(ECR.has(c.slug));
  });
});

describe("structured data", () => {
  it("builds breadcrumbs, FAQs and an item list", () => {
    expect(breadcrumbJsonLd([{ name: "Home", url: "https://x.test/" }]).itemListElement).toEqual([{ "@type": "ListItem", position: 1, name: "Home", item: "https://x.test/" }]);
    expect(faqJsonLd([])).toBeNull();
    expect(faqJsonLd([{ question: "Q?", answer: "<b>A</b>" }])?.mainEntity).toEqual([{ "@type": "Question", name: "Q?", acceptedAnswer: { "@type": "Answer", text: "A" } }]);
    expect(openingsJsonLd("x", [])).toBeNull();
  });
});
