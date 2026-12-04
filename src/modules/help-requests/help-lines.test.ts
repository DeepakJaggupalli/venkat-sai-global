import { describe, expect, it } from "vitest";

import { BEFORE_YOU_FLY } from "@/modules/seo-landing/content/before-you-fly";

import { helpContactsFor, helpLineEntries, helpLineEntry } from "./help-lines";

const SAFE_HREF = /^(https:\/\/|tel:\+?\d+$|mailto:)/;

describe("help line entries", () => {
  it("turns every sourced help line into at least one entry; every PBSK line is a link", () => {
    for (const line of BEFORE_YOU_FLY.helpLines) {
      const entries = helpLineEntries(line);
      expect(entries.length).toBeGreaterThan(0);
      if (line.name.startsWith("Pravasi Bharatiya Sahayata Kendra")) {
        for (const e of entries) expect(e.href, e.text).toBeTruthy();
      }
    }
  });

  it("makes tel:, mailto: and https links", () => {
    expect(helpLineEntry("From India (toll-free): 1800 11 3090").href).toBe("tel:1800113090");
    expect(helpLineEntry("From abroad: +91 11 2688 5021").href).toBe("tel:+911126885021");
    expect(helpLineEntry("Email: helpline@mea.gov.in").href).toBe("mailto:helpline@mea.gov.in");
    expect(helpLineEntry("madad.gov.in").href).toBe("https://madad.gov.in");
    expect(helpLineEntry("Ask at the office").href).toBeNull();
  });
});

describe("helpContactsFor", () => {
  it("lists the Indian embassy and consulate for the UAE only", () => {
    const c = helpContactsFor("AE");
    expect(c.embassy?.links.map((l) => l.url)).toEqual(expect.arrayContaining(["https://www.indembassyuae.gov.in", "https://www.cgidubai.gov.in"]));
    for (const l of c.embassy?.links ?? []) expect(l.label).toMatch(/^(Embassy of India|Consulate General of India)/);
  });

  it("lists Riyadh and Jeddah for Saudi Arabia (lower case code works)", () => {
    const labels = helpContactsFor("sa").embassy?.links.map((l) => l.label).join(" ") ?? "";
    expect(labels).toContain("Riyadh");
    expect(labels).toContain("Jeddah");
  });

  it("has no embassy block for countries without reviewed content", () => {
    expect(helpContactsFor("SG").embassy).toBeNull();
    expect(helpContactsFor(null).embassy).toBeNull();
    expect(helpContactsFor(null).lines.length).toBe(BEFORE_YOU_FLY.helpLines.length);
  });

  it("only produces https, tel and mailto links", () => {
    for (const code of ["AE", "SA", "QA", "KW", "OM", "BH", null]) {
      const c = helpContactsFor(code);
      for (const group of c.lines) {
        expect(group.source.url).toMatch(/^https:\/\//);
        for (const e of group.entries) if (e.href) expect(e.href).toMatch(SAFE_HREF);
      }
      for (const l of c.embassy?.links ?? []) expect(l.url).toMatch(/^https:\/\//);
    }
  });
});
