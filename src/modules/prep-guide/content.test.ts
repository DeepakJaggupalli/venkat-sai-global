import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { featureForPath } from "@/config/feature-paths";
import safety from "@/i18n/messages/en/public-safety.json";
import { practiceTestBySlug } from "@/modules/practice-tests/content";

import { PREP_GUIDE_PATH, PREP_GUIDE_REVIEWED_ON, PREP_NEXT_LINKS, PREP_SECTIONS, PREP_SOURCES, prepGuidePath, prepLinkHref } from "./content";
import { PREP_GUIDE_TEXT } from "./english";
import { stringLeaves } from "./test-fixtures";
import { PREP_LINK_KEYS, PREP_SECTION_IDS, type PrepSectionId } from "./types";

const PUBLIC_APP = path.resolve(__dirname, "../../app/(public)");
const codePoints = (text: string) => [...text].length;
const leaves = stringLeaves(PREP_GUIDE_TEXT);
const sectionOf = (key: string) => (key.startsWith("sections.") ? (key.split(".")[1] as PrepSectionId) : null);

const BANNED = /\b(best|No\. ?1|guarantee[ds]?|certified)\b|100%/i;
const MONEY = /₹|\bRs\.?\s|\b(INR|AED|SAR|QAR|KWD|OMR|BHD)\b|\$/;
/** Legal or official process words: the sentence needs an official source in its section. */
const LEGAL = [/eMigrate|MADAD|\bECR\b|PDOT|Skill Verification/, /cyber crime|emigration clearance/i];
/** Switchable pages are reached only through the filtered links, never named in the body text. */
const SWITCHABLE_PAGE = /Before you fly|practice test|Verify our staff|Arabic for work/i;
const OFFICIAL_HOSTS = new Set(["emigrate.gov.in", "madad.gov.in", "cybercrime.gov.in", "www.mea.gov.in", "msde.gov.in", "nsdcindia.org"]);

describe("prep guide English text", () => {
  it("fits search result limits", () => {
    expect(codePoints(PREP_GUIDE_TEXT.metaTitle)).toBeLessThanOrEqual(50);
    expect(codePoints(PREP_GUIDE_TEXT.metaDescription)).toBeLessThanOrEqual(158);
  });

  it("gives every section the content its style needs", () => {
    for (const layout of PREP_SECTIONS) {
      const section = PREP_GUIDE_TEXT.sections[layout.id];
      expect(section.heading.trim().length, layout.id).toBeGreaterThan(0);
      expect(section.items.length, layout.id).toBeGreaterThan(0);
      if (layout.style === "qa") {
        expect(section.qa?.length ?? 0, layout.id).toBeGreaterThanOrEqual(3);
        expect(section.itemsHeading, layout.id).toBeTruthy();
      } else {
        expect(section.qa, layout.id).toBeUndefined();
      }
    }
    expect(PREP_GUIDE_TEXT.sections.bring.note).toBeTruthy();
    expect(PREP_SECTIONS.find((s) => s.id === "bring")?.style).toBe("checklist");
  });

  it("makes no promises or claims: no exclamation marks, superlatives, money or numbers", () => {
    for (const [key, text] of leaves) {
      expect(text.trim().length, key).toBeGreaterThan(0);
      expect(text, key).not.toContain("!");
      expect(text, key).not.toMatch(BANNED);
      expect(text, key).not.toMatch(MONEY);
      expect(text, key).not.toMatch(/\d/);
    }
  });

  it("says that workers never pay a placement fee, in the safe recruitment page's words", () => {
    const neverPay = PREP_GUIDE_TEXT.sections["never-pay"].paragraphs.join(" ");
    expect(neverPay).toContain("Venkat Sai never charges candidates a placement fee");
    const testFee = "paid for by the employer or by Venkat Sai, never by you";
    expect(neverPay).toContain(testFee);
    expect(safety["promise.noTestFee"]).toContain(testFee);
    expect(PREP_SECTIONS.find((s) => s.id === "never-pay")?.links).toEqual(expect.arrayContaining(["verifyStaff", "safeRecruitment"]));
  });

  it("calls a test result a Venkat Sai assessment, never a government certificate", () => {
    const tradeTest = PREP_GUIDE_TEXT.sections["trade-test"].items.join(" ");
    expect(tradeTest).toContain("Venkat Sai assessment");
    expect(tradeTest).toContain("not a government certificate");
  });

  it("puts every legal or official process sentence in a section with an official source", () => {
    for (const [key, text] of leaves) {
      if (!LEGAL.some((re) => re.test(text))) continue;
      const id = sectionOf(key);
      expect(id, `${key} is outside the sections`).not.toBeNull();
      expect(PREP_SECTIONS.find((s) => s.id === id)?.sources.length ?? 0, `${key} needs a source`).toBeGreaterThan(0);
    }
  });

  it("never names a switchable page in the body text", () => {
    for (const [key, text] of leaves) {
      if (key.startsWith("labels.links.")) continue;
      expect(text, key).not.toMatch(SWITCHABLE_PAGE);
    }
  });
});

describe("prep guide layout, sources and links", () => {
  it("lists the sections in page order", () => {
    expect(PREP_SECTIONS.map((s) => s.id)).toEqual([...PREP_SECTION_IDS]);
  });

  it("links only to https pages on official government hosts", () => {
    for (const source of [...Object.values(PREP_SOURCES), ...PREP_SECTIONS.flatMap((s) => s.sources)]) {
      const url = new URL(source.url);
      expect(url.protocol, source.url).toBe("https:");
      expect(OFFICIAL_HOSTS.has(url.hostname), source.url).toBe(true);
      expect(source.label.trim().length, source.url).toBeGreaterThan(0);
    }
  });

  it("uses every link key, and each one leads to a real page", () => {
    const used = new Set([...PREP_SECTIONS.flatMap((s) => s.links), ...PREP_NEXT_LINKS]);
    expect([...used].sort()).toEqual([...PREP_LINK_KEYS].sort());
    expect(practiceTestBySlug("site-safety")).toBeDefined();
    for (const key of PREP_LINK_KEYS) {
      const href = prepLinkHref(key);
      expect(href.startsWith("/"), key).toBe(true);
      if (key === "siteSafetyTest") continue;
      expect(existsSync(path.join(PUBLIC_APP, href, "page.tsx")), `${key}: ${href}`).toBe(true);
    }
  });

  it("carries ?lang only to the pages that honour it", () => {
    const withLang = PREP_LINK_KEYS.filter((key) => prepLinkHref(key, "te").includes("?lang=te"));
    expect(withLang.sort()).toEqual(["practiceTests", "safeRecruitment", "siteSafetyTest", "verifyStaff"]);
    for (const key of PREP_LINK_KEYS) expect(prepLinkHref(key), key).not.toContain("?");
    expect(prepLinkHref("siteSafetyTest", "hi")).toBe("/practice-tests/site-safety?lang=hi");
  });

  it("passes on Odia or Arabic only to the pages that have it", () => {
    expect(prepLinkHref("safeRecruitment", "or")).toBe("/safe-recruitment?lang=or");
    expect(prepLinkHref("safeRecruitment", "ar")).toBe("/safe-recruitment?lang=ar");
    expect(prepLinkHref("verifyStaff", "or")).toBe("/verify-staff");
    expect(prepLinkHref("practiceTests", "or")).toBe("/practice-tests?lang=en");
    expect(prepLinkHref("siteSafetyTest", "ar")).toBe("/practice-tests/site-safety?lang=en");
    expect(prepLinkHref("beforeYouFly", "or")).toBe(prepLinkHref("beforeYouFly"));
  });

  it("has its own path behind its own switch", () => {
    expect(PREP_GUIDE_PATH).toBe("/prepare");
    expect(prepGuidePath()).toBe("/prepare");
    expect(prepGuidePath("te")).toBe("/prepare?lang=te");
    expect(featureForPath(prepGuidePath("hi"))).toBe("site.prep_guide");
    expect(existsSync(path.join(PUBLIC_APP, PREP_GUIDE_PATH, "page.tsx"))).toBe(true);
  });

  it("records a real review date that is not in the future", () => {
    expect(PREP_GUIDE_REVIEWED_ON).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(`${PREP_GUIDE_REVIEWED_ON}T00:00:00Z`).toISOString().slice(0, 10)).toBe(PREP_GUIDE_REVIEWED_ON);
    expect(PREP_GUIDE_REVIEWED_ON <= new Date().toISOString().slice(0, 10)).toBe(true);
  });
});
