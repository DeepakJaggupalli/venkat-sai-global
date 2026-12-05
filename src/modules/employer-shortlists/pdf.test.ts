import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { drawNotePage, drawProfileSheet, finishShortlistPdf, stampFooterText, stampPages, type PdfStamp, type ProfileSheet } from "./pdf";

const A4_WIDTH = 595.28;
const LETTER: [number, number] = [612, 792];

const sheet = (over: Partial<ProfileSheet> = {}): ProfileSheet => ({
  title: "Candidate 3 · R. K. N.",
  trade: "TIG welder",
  experienceSummary: "6 years abroad and 2 years in India",
  assessmentNote: "Clean root pass on 6G pipe in the trade test.",
  videoTitles: ["Root pass on 6G pipe", "Cap pass"],
  shortlistTitle: "TIG welders, first batch",
  shortlistCode: "VSG-SHL-000123",
  requirementCode: "VSG-REQ-000123",
  requirementTitle: "Welders for a refinery shutdown",
  level: "initials",
  ...over,
});

const stamp: PdfStamp = { employerName: "Example Contracting", requirementCode: "VSG-REQ-000123", shortlistCode: "VSG-SHL-000123", date: "4 Dec 2026" };

async function letterPdf(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage(LETTER).drawText(`CV page ${i + 1}`, { x: 50, y: 700, size: 12 });
  return doc.save();
}

describe("employer shortlist PDF", () => {
  it("draws the profile sheet on exactly one A4 page, even with long texts and many videos", async () => {
    const doc = await PDFDocument.create();
    await drawProfileSheet(
      doc,
      sheet({ experienceSummary: "Long experience text. ".repeat(40), assessmentNote: "Long assessment text. ".repeat(40), videoTitles: Array.from({ length: 20 }, (_, i) => `Video ${i + 1}`), level: "full" }),
    );
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getPage(0).getWidth()).toBeCloseTo(A4_WIDTH, 1);
  });

  it("puts the A4 profile sheet first, then the merged pages in order", async () => {
    const { bytes, pageCount } = await finishShortlistPdf({ sheet: sheet({ level: "full" }), parts: [{ kind: "pdf", bytes: await letterPdf(2) }], stamp });
    expect(pageCount).toBe(3);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(3);
    expect(doc.getPage(0).getWidth()).toBeCloseTo(A4_WIDTH, 1);
    expect(doc.getPage(1).getSize()).toEqual({ width: LETTER[0], height: LETTER[1] });
    expect(doc.getPage(2).getSize()).toEqual({ width: LETTER[0], height: LETTER[1] });
  });

  it("adds a note page when there is no CV to merge", async () => {
    const { pageCount } = await finishShortlistPdf({ sheet: sheet({ level: "full" }), parts: [{ kind: "note", title: "Curriculum vitae", body: "Available on request." }], stamp });
    expect(pageCount).toBe(2);
    const doc = await PDFDocument.create();
    await drawNotePage(doc, "Curriculum vitae", "Available on request.");
    expect(doc.getPageCount()).toBe(1);
  });

  it("gives the initials level a single page", async () => {
    const { pageCount } = await finishShortlistPdf({ sheet: sheet(), parts: [], stamp });
    expect(pageCount).toBe(1);
  });

  it("stamps every page without adding pages, and names the employer, requirement and shortlist in the metadata", async () => {
    const doc = await PDFDocument.load(await letterPdf(2));
    await stampPages(doc, stamp);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getTitle()).toBe("Candidate shortlist VSG-SHL-000123");
    expect(doc.getSubject()).toBe(stampFooterText(stamp));
    expect(doc.getAuthor()).toBe("Venkat Sai Global");
    expect(doc.getKeywords()).toContain("VSG-REQ-000123");

    const saved = await PDFDocument.load(await doc.save());
    expect(saved.getSubject()).toContain("Example Contracting");
  });

  it("writes the footer line the employer reads on every page", () => {
    expect(stampFooterText(stamp)).toBe("Shared in confidence by Venkat Sai Global with Example Contracting for VSG-REQ-000123 on 4 Dec 2026 · VSG-SHL-000123. Do not forward.");
  });

  it("does not fail on names in Telugu, Hindi or Arabic (the standard fonts only encode WinAnsi)", async () => {
    const { pageCount } = await finishShortlistPdf({
      sheet: sheet({ title: "Candidate 1 · రవి కుమార్ नायडू", trade: "Welder", level: "full" }),
      parts: [{ kind: "note", title: "سيرة ذاتية", body: "రవి" }],
      stamp: { ...stamp, employerName: "شركة المثال" },
    });
    expect(pageCount).toBe(2);
  });
});
