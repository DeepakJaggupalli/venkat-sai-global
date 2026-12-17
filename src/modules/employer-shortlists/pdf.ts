/**
 * The employer's PDF for one person (pure pdf-lib, standard Helvetica, WinAnsi only; unit-tested in pdf.test.ts): a
 * one-page A4 profile sheet (also the cover of the CV pack), then the parts the caller passes (merged PDFs or note
 * pages), then a light diagonal "Confidential · <employer>" and a "Shared in confidence… Do not forward." footer on
 * every page, including merged CV and certificate pages. The caller decides what may go in (pack.ts).
 */
import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

import { TRADE_TEST_DISCLAIMER } from "@/modules/documents/templates";
import { makeWinAnsiSanitizer } from "@/modules/resume-service/render/pdf";
import { drawLetterhead, drawLetterheadFooter, letterheadFooterHeight, type LetterheadInput } from "@/server/pdf/letterhead";

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 56;
const WIDTH = A4[0] - 2 * MARGIN;
const BLACK = rgb(0.07, 0.07, 0.08);
const MUTED = rgb(0.36, 0.36, 0.4);
const RULE = rgb(0.85, 0.85, 0.87);
/** Space kept free above the footer stamp on generated pages. */
const BOTTOM = 72;
const MAX_VIDEO_TITLES = 8;
/** The letterhead footer's lowest line, clear of the stamp box (at most three lines) at the foot of every page. */
const LETTERHEAD_FOOTER_BOTTOM = 52;

export type ProfileSheet = {
  /** "Candidate 3 · R. K. N." or with the full name. */
  title: string;
  trade: string;
  experienceSummary: string | null;
  assessmentNote: string | null;
  videoTitles: readonly string[];
  shortlistTitle: string;
  shortlistCode: string;
  requirementCode: string;
  requirementTitle: string;
  level: "initials" | "full";
};

export type PdfStamp = { employerName: string; requirementCode: string; shortlistCode: string; /** As printed, e.g. "4 Dec 2026". */ date: string };

export type PdfPart = { kind: "pdf"; bytes: Uint8Array } | { kind: "note"; title: string; body: string };

type Fonts = { regular: PDFFont; bold: PDFFont; clean: (s: string) => string };

async function embedFonts(doc: PDFDocument): Promise<Fonts> {
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  return { regular, bold, clean: makeWinAnsiSanitizer(regular) };
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width || !line) line = next;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Writes top-down on one page; lines beyond `maxLines` end with an ellipsis so the sheet stays one page. */
class Sheet {
  y: number;
  constructor(
    readonly page: PDFPage,
    readonly fonts: Fonts,
    top: number = A4[1] - MARGIN,
    readonly bottom: number = BOTTOM,
  ) {
    this.y = top;
  }

  text(value: string, opts: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; maxLines?: number; gap?: number } = {}): void {
    const size = opts.size ?? 11;
    const font = opts.bold ? this.fonts.bold : this.fonts.regular;
    let lines = wrap(this.fonts.clean(value), font, size, WIDTH);
    if (opts.maxLines && lines.length > opts.maxLines) lines = [...lines.slice(0, opts.maxLines - 1), `${lines[opts.maxLines - 1]} ...`];
    for (const line of lines) {
      if (this.y - size < this.bottom) return;
      this.page.drawText(line, { x: MARGIN, y: this.y - size, size, font, color: opts.color ?? BLACK });
      this.y -= size * 1.4;
    }
    this.y -= opts.gap ?? 4;
  }

  heading(value: string): void {
    this.y -= 8;
    this.page.drawLine({ start: { x: MARGIN, y: this.y }, end: { x: A4[0] - MARGIN, y: this.y }, thickness: 0.6, color: RULE });
    this.y -= 8;
    this.text(value, { size: 12, bold: true, gap: 2 });
  }
}

/** A new A4 page; with a letterhead (brand.letterhead_packs) its footer, and its header when `header` is set. */
function letterheadSheet(doc: PDFDocument, f: Fonts, letterhead: LetterheadInput, header: boolean): Sheet {
  const page = doc.addPage(A4);
  drawLetterheadFooter(page, f, letterhead, { x: MARGIN, width: WIDTH, orientation: "portrait", bottom: LETTERHEAD_FOOTER_BOTTOM });
  const top = header ? drawLetterhead(page, f, letterhead, { x: MARGIN, top: A4[1] - 40, width: WIDTH, orientation: "portrait" }) : A4[1] - MARGIN;
  return new Sheet(page, f, top, LETTERHEAD_FOOTER_BOTTOM + letterheadFooterHeight(letterhead, "portrait") + 8);
}

/** One A4 page: the candidate's card as the employer sees it (never contact details, codes or a photo). */
export async function drawProfileSheet(doc: PDFDocument, card: ProfileSheet, fonts?: Fonts, letterhead: LetterheadInput | null = null): Promise<void> {
  const f = fonts ?? (await embedFonts(doc));
  const s = letterhead ? letterheadSheet(doc, f, letterhead, true) : new Sheet(doc.addPage(A4), f);
  if (!letterhead) s.text("VENKAT SAI GLOBAL", { size: 9, bold: true, color: MUTED, gap: 0 });
  s.text(card.level === "full" ? "Candidate profile and CV pack" : "Candidate profile", { size: 9, color: MUTED, gap: 10 });
  s.text(card.title, { size: 20, bold: true, maxLines: 2, gap: 6 });
  s.text(`Trade: ${card.trade}`, { size: 12, maxLines: 2 });

  s.heading("Experience");
  s.text(card.experienceSummary?.trim() || "Ask us for the details of this candidate's experience.", { maxLines: 6, color: card.experienceSummary ? BLACK : MUTED });

  s.heading("Venkat Sai assessment");
  const assessment = card.assessmentNote?.trim();
  s.text(assessment || "No Venkat Sai assessment recorded yet.", { maxLines: 6, color: assessment ? BLACK : MUTED });
  if (assessment) s.text(TRADE_TEST_DISCLAIMER, { size: 9, color: MUTED, maxLines: 3 });

  if (card.videoTitles.length) {
    s.heading("Skill videos");
    for (const title of card.videoTitles.slice(0, MAX_VIDEO_TITLES)) s.text(`- ${title}`, { maxLines: 1, gap: 0 });
    const more = card.videoTitles.length - MAX_VIDEO_TITLES;
    if (more > 0) s.text(`and ${more} more`, { color: MUTED, gap: 0 });
    s.text("Watch them on the shortlist page.", { size: 10, color: MUTED });
  }

  s.heading("Shortlist");
  s.text(`${card.shortlistTitle} (${card.shortlistCode}) for ${card.requirementCode}, ${card.requirementTitle}`, { maxLines: 3 });
  if (card.level === "full") s.text("The pages after this sheet: the candidate's CV without contact details, then certificates and licences when we have them.", { size: 10, color: MUTED, maxLines: 3 });
  s.text("We share contact details when you choose to interview. Venkat Sai Global never charges workers a placement fee.", { size: 10, color: MUTED, maxLines: 3 });
}

/** A plain A4 page with a title and a short text (for example "The full CV is available on request"). */
export async function drawNotePage(doc: PDFDocument, title: string, body: string, fonts?: Fonts, letterhead: LetterheadInput | null = null): Promise<void> {
  const f = fonts ?? (await embedFonts(doc));
  const s = letterhead ? letterheadSheet(doc, f, letterhead, false) : new Sheet(doc.addPage(A4), f);
  s.text(title, { size: 18, bold: true, maxLines: 3, gap: 10 });
  s.text(body, { size: 12, maxLines: 20 });
}

export function stampFooterText(stamp: PdfStamp): string {
  return `Shared in confidence by Venkat Sai Global with ${stamp.employerName} for ${stamp.requirementCode} on ${stamp.date} · ${stamp.shortlistCode}. Do not forward.`;
}

/** Diagonal watermark and footer on every page; title, subject and author in the metadata. */
export async function stampPages(doc: PDFDocument, stamp: PdfStamp, fonts?: Fonts): Promise<void> {
  const f = fonts ?? (await embedFonts(doc));
  const mark = f.clean(`Confidential · ${stamp.employerName}`);
  const footer = f.clean(stampFooterText(stamp));
  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const angle = Math.atan2(height, width);
    const size = Math.max(18, Math.min(44, (Math.hypot(width, height) * 0.7) / Math.max(1, f.bold.widthOfTextAtSize(mark, 1))));
    const w = f.bold.widthOfTextAtSize(mark, size);
    page.drawText(mark, {
      x: width / 2 - (w / 2) * Math.cos(angle) + (size / 3) * Math.sin(angle),
      y: height / 2 - (w / 2) * Math.sin(angle) - (size / 3) * Math.cos(angle),
      size,
      font: f.bold,
      color: rgb(0.55, 0.55, 0.6),
      opacity: 0.16,
      rotate: degrees((angle * 180) / Math.PI),
    });
    const lines = wrap(footer, f.regular, 7.5, width - 48).slice(0, 3);
    const boxHeight = lines.length * 10 + 8;
    page.drawRectangle({ x: 0, y: 0, width, height: boxHeight + 6, color: rgb(1, 1, 1), opacity: 0.85 });
    lines.forEach((line, i) => page.drawText(line, { x: 24, y: 8 + (lines.length - 1 - i) * 10, size: 7.5, font: f.regular, color: MUTED }));
  }
  doc.setTitle(`Candidate shortlist ${stamp.shortlistCode}`);
  doc.setSubject(footer);
  doc.setAuthor("Venkat Sai Global");
  doc.setCreator("Venkat Sai Global");
  doc.setProducer("Venkat Sai Global");
  doc.setKeywords(["confidential", stamp.shortlistCode, stamp.requirementCode]);
}

/**
 * Profile sheet, then the parts in order, every page stamped. With a letterhead the profile sheet carries it and our
 * own pages (sheet and notes) its footer above the stamp; merged CV and certificate pages keep only the stamp.
 */
export async function finishShortlistPdf(input: { sheet: ProfileSheet; parts: readonly PdfPart[]; stamp: PdfStamp; letterhead?: LetterheadInput | null }): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const doc = await PDFDocument.create();
  const fonts = await embedFonts(doc);
  const letterhead = input.letterhead ?? null;
  await drawProfileSheet(doc, input.sheet, fonts, letterhead);
  for (const part of input.parts) {
    if (part.kind === "note") {
      await drawNotePage(doc, part.title, part.body, fonts, letterhead);
      continue;
    }
    const source = await PDFDocument.load(part.bytes, { ignoreEncryption: true, updateMetadata: false });
    for (const page of await doc.copyPages(source, source.getPageIndices())) doc.addPage(page);
  }
  await stampPages(doc, input.stamp, fonts);
  return { bytes: await doc.save(), pageCount: doc.getPageCount() };
}
