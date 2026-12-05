import { describe, expect, it } from "vitest";

import { TRADES } from "@/modules/seo-landing/registry";

import { PRACTICE_TESTS, PRACTICE_TESTS_PATH, practiceTestBySlug, practiceTestPath, practiceTestsForTrade, practiceTestsIndexPath } from "./content";

const questions = PRACTICE_TESTS.flatMap((t) => t.questions);
const normalise = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");
const sentences = (text: string) => text.trim().split(/(?<=[.?!])\s+/).filter(Boolean);
const allText = PRACTICE_TESTS.flatMap((t) => [t.name, t.title, t.metaTitle, t.metaDescription, t.summary, t.suits, ...t.questions.flatMap((q) => [q.question, ...q.options, q.explanation])]).join("\n");

describe("practice tests content", () => {
  it("has the planned tests with unique, URL-safe slugs", () => {
    const slugs = PRACTICE_TESTS.map((t) => t.slug);
    expect(slugs).toEqual(["site-safety", "welder", "pipe-fitter", "electrician", "plumber", "hvac-technician", "rigger", "scaffolder"]);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("gives every test 10 to 15 questions", () => {
    for (const t of PRACTICE_TESTS) {
      expect(t.questions.length, t.slug).toBeGreaterThanOrEqual(10);
      expect(t.questions.length, t.slug).toBeLessThanOrEqual(15);
    }
  });

  it("uses unique question ids and never repeats a question", () => {
    expect(new Set(questions.map((q) => q.id)).size).toBe(questions.length);
    expect(new Set(questions.map((q) => normalise(q.question))).size).toBe(questions.length);
    for (const t of PRACTICE_TESTS) for (const q of t.questions) expect(q.id.startsWith(`${t.slug}-`), q.id).toBe(true);
  });

  it("has four different options and exactly one correct answer per question", () => {
    for (const q of questions) {
      expect(q.question.trim().endsWith("?"), q.id).toBe(true);
      expect(q.options, q.id).toHaveLength(4);
      for (const option of q.options) expect(option.trim().length, q.id).toBeGreaterThan(0);
      expect(new Set(q.options.map(normalise)).size, q.id).toBe(4);
      expect(Number.isInteger(q.correctIndex), q.id).toBe(true);
      expect(q.correctIndex, q.id).toBeGreaterThanOrEqual(0);
      expect(q.correctIndex, q.id).toBeLessThan(q.options.length);
    }
  });

  it("explains every answer in one or two sentences", () => {
    for (const q of questions) {
      expect(q.explanation.trim().length, q.id).toBeGreaterThan(20);
      expect(q.explanation.trim(), q.id).toMatch(/\.$/);
      expect(sentences(q.explanation).length, q.id).toBeLessThanOrEqual(2);
    }
  });

  it("does not put every right answer in the same position", () => {
    for (const t of PRACTICE_TESTS) expect(new Set(t.questions.map((q) => q.correctIndex)).size, t.slug).toBeGreaterThanOrEqual(3);
  });

  // Otherwise "pick the longest option" scores well without any trade knowledge.
  it("does not make the right answer the longest option in most questions", () => {
    for (const t of PRACTICE_TESTS) {
      const giveaways = t.questions.filter((q) => q.options.every((o, i) => i === q.correctIndex || o.length < q.options[q.correctIndex].length)).length;
      expect(giveaways, t.slug).toBeLessThanOrEqual(Math.ceil(t.questions.length / 2));
    }
  });

  it("fits search result limits and follows the content rules", () => {
    for (const t of PRACTICE_TESTS) {
      expect(t.metaTitle.length, t.slug).toBeLessThanOrEqual(50);
      expect(t.metaDescription.length, t.slug).toBeLessThanOrEqual(158);
      expect(t.summary.trim().length, t.slug).toBeGreaterThan(0);
      expect(t.suits.trim().length, t.slug).toBeGreaterThan(0);
    }
    expect(allText).not.toMatch(/\b(best|No\. ?1|guarantee[ds]?|certified|100%)\b/i);
    expect(allText).not.toContain("!");
    // Money would have to name its currency; the tests have no prices at all.
    expect(allText).not.toMatch(/₹|\bRs\.?\s|\bINR\b/);
  });

  it("links each test to trades that have a /trade-jobs page", () => {
    const tradeSlugs = new Set(TRADES.map((t) => t.slug));
    for (const t of PRACTICE_TESTS) {
      if (t.trades === "all") continue;
      expect(t.trades.length, t.slug).toBeGreaterThan(0);
      for (const slug of t.trades) expect(tradeSlugs.has(slug), `${t.slug} -> ${slug}`).toBe(true);
    }
    expect(PRACTICE_TESTS.filter((t) => t.trades === "all").map((t) => t.slug)).toEqual(["site-safety"]);
  });

  it("suggests the trade's own test first, then the site safety test", () => {
    expect(practiceTestsForTrade("welder").map((t) => t.slug)).toEqual(["welder", "site-safety"]);
    expect(practiceTestsForTrade("hvac-technician").map((t) => t.slug)).toEqual(["hvac-technician", "site-safety"]);
    expect(practiceTestsForTrade("driver").map((t) => t.slug)).toEqual(["site-safety"]);
  });

  it("finds tests by slug and builds their paths", () => {
    expect(practiceTestBySlug("rigger")?.name).toBe("Rigger");
    expect(practiceTestBySlug("unknown")).toBeUndefined();
    expect(practiceTestPath("plumber")).toBe("/practice-tests/plumber");
    expect(PRACTICE_TESTS_PATH).toBe("/practice-tests");
  });

  it("adds ?lang= only when a language is given, so the sitemap, footer and trade pages keep the bare path", () => {
    expect(practiceTestPath("welder")).toBe("/practice-tests/welder");
    expect(practiceTestPath("welder", "te")).toBe("/practice-tests/welder?lang=te");
    expect(practiceTestPath("welder", "en")).toBe("/practice-tests/welder?lang=en");
    expect(practiceTestsIndexPath()).toBe("/practice-tests");
    expect(practiceTestsIndexPath("hi")).toBe("/practice-tests?lang=hi");
  });
});
