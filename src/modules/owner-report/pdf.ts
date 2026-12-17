/**
 * The owner report as a PDF (pdf-lib, A4 portrait; pure: no database, unit-tested in pdf.test.ts), built from the same
 * report model as the page. Standard Helvetica through the WinAnsi sanitiser (text in other scripts prints as "?"
 * instead of failing) and money as "AED 12,500.00" (the rupee sign is not in WinAnsi), always with its own currency.
 * One table per section; a table that runs past the page continues on the next one with its header repeated.
 */
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

import { BRAND } from "@/config/site";
import { pdfMoney } from "@/modules/commercial/worker-invoices-pdf";
import { makeWinAnsiSanitizer } from "@/modules/resume-service/render/pdf";
import { drawLetterhead, drawLetterheadFooter, letterheadFooterHeight, type LetterheadInput } from "@/server/pdf/letterhead";

import { reportFilename } from "./periods";
import { changeText, moneyChangeText } from "./sections";
import type { MoneyRow, OwnerReport, ReportMetric } from "./types";

export const PDF_FOOTER = `${BRAND.name} - internal report from our own records`;
/** Shown in the comparison columns of "now" figures (current state, not compared). */
export const NOT_COMPARED = "-";

export type PdfRow = { label: string; current: string; previous: string; change: string };
export type PdfSection = { title: string; rows: PdfRow[] };
export type OwnerReportPdfModel = {
  title: string;
  period: string;
  comparison: string;
  columns: { current: string; previous: string };
  sections: PdfSection[];
  printedOn: string;
  filename: string;
};

const moneyCell = (count: number, amountMinor: number, currency: string) => `${count} | ${pdfMoney(amountMinor, currency)}`;

function moneyRows(label: string, rows: MoneyRow[], now: boolean): PdfRow[] {
  if (!rows.length) return [{ label, current: "None", previous: now ? NOT_COMPARED : "None", change: now ? NOT_COMPARED : "Same" }];
  return rows.map((r) => ({
    label: `${label} (${r.currency})`,
    current: moneyCell(r.current.count, r.current.amountMinor, r.currency),
    previous: r.previous ? moneyCell(r.previous.count, r.previous.amountMinor, r.currency) : NOT_COMPARED,
    change: r.previous ? moneyChangeText(r.current.amountMinor, r.previous.amountMinor, r.currency, pdfMoney) : NOT_COMPARED,
  }));
}

function metricRows(m: ReportMetric): PdfRow[] {
  switch (m.kind) {
    case "count":
      return [{ label: m.label, current: String(m.current), previous: String(m.previous), change: changeText(m.current, m.previous) }];
    case "now":
      return [{ label: m.label, current: `${m.current} (now)`, previous: NOT_COMPARED, change: NOT_COMPARED }];
    default:
      return moneyRows(m.label, m.rows, m.kind === "money_now");
  }
}

export function buildOwnerReportPdfModel(report: OwnerReport, printedOn: string): OwnerReportPdfModel {
  const { range } = report;
  return {
    title: range.kind === "week" ? "Weekly report" : "Monthly report",
    period: `${range.label}${range.partial ? " (so far)" : ""}`,
    comparison: `Each figure is compared with ${range.prevLabel}. Money is shown per currency (count | amount) and never added together.`,
    columns: range.columns,
    sections: report.sections.map((s) => ({ title: s.title, rows: s.metrics.flatMap(metricRows) })),
    printedOn,
    filename: reportFilename(range),
  };
}

const INK = rgb(0.04, 0.04, 0.045);
const GREY = rgb(0.36, 0.36, 0.4);
const LINE = rgb(0.8, 0.8, 0.83);
const SHADE = rgb(0.95, 0.96, 0.97);

const W = 595.28;
const H = 841.89;
const X = 42;
const CONTENT_W = W - 2 * X;
const TOP = H - 48;
const BOTTOM = 56;
const COLS = [235, 104, 104, CONTENT_W - 235 - 208] as const;
const SIZE = 9;
const LEADING = 11;
const PAD = 4;

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  lines.push(line);
  return lines;
}

/** `letterhead` (brand.letterhead_reports): the one letterhead on the first page and its footer on every page; null = the previous look. */
export async function renderOwnerReportPdf(model: OwnerReportPdfModel, letterhead: LetterheadInput | null = null): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${model.title} - ${model.period}`);
  doc.setAuthor(BRAND.name);
  doc.setCreator(BRAND.name);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const clean = makeWinAnsiSanitizer(regular);
  const lift = letterhead ? letterheadFooterHeight(letterhead, "portrait") : 0;
  const bottom = BOTTOM + lift;

  let page: PDFPage = doc.addPage([W, H]);
  let y = TOP;

  const text = (value: string, x: number, size: number, font: PDFFont = regular, color = INK) => page.drawText(value, { x, y, size, font, color });
  const newPage = () => {
    page = doc.addPage([W, H]);
    y = TOP;
  };

  // Title block (first page only): the letterhead with the printed date, or the brand line.
  const printed = clean(`Printed ${model.printedOn}`);
  if (letterhead) y = drawLetterhead(page, { regular, bold }, letterhead, { x: X, top: H - 40, width: CONTENT_W, orientation: "portrait", aside: printed });
  else {
    text(clean(BRAND.name.toUpperCase()), X, 9, bold, GREY);
    text(printed, W - X - regular.widthOfTextAtSize(printed, 8), 8, regular, GREY);
    y -= 24;
  }
  text(clean(model.title), X, 18, bold);
  y -= 20;
  text(clean(model.period), X, 12, bold);
  y -= 16;
  for (const line of wrap(clean(model.comparison), regular, 9, CONTENT_W)) {
    text(line, X, 9, regular, GREY);
    y -= 12;
  }
  y -= 8;

  const header: PdfRow = { label: "Item", current: model.columns.current, previous: model.columns.previous, change: "Change" };
  // Headers and the period column are bold; wrapping measures with the font each cell is drawn in.
  const fontFor = (i: number, isHeader: boolean) => (isHeader || i === 1 ? bold : regular);
  const cells = (row: PdfRow, isHeader = false) => [row.label, row.current, row.previous, row.change].map((v, i) => wrap(clean(v), fontFor(i, isHeader), SIZE, COLS[i]! - 2 * PAD));
  const rowHeight = (lines: string[][]) => Math.max(...lines.map((l) => l.length)) * LEADING + 2 * PAD;

  const drawRow = (row: PdfRow, isHeader: boolean) => {
    const lines = cells(row, isHeader);
    const h = rowHeight(lines);
    let x = X;
    lines.forEach((cellLines, i) => {
      const w = COLS[i]!;
      page.drawRectangle({ x, y: y - h, width: w, height: h, borderColor: LINE, borderWidth: 0.6, color: isHeader ? SHADE : undefined });
      cellLines.forEach((line, j) => {
        const lineY = y - PAD - SIZE - j * LEADING + 1;
        const font = fontFor(i, isHeader);
        // Numbers are right-aligned so they line up.
        const lx = i === 0 ? x + PAD : x + w - PAD - font.widthOfTextAtSize(line, SIZE);
        page.drawText(line, { x: lx, y: lineY, size: SIZE, font, color: INK });
      });
      x += w;
    });
    y -= h;
  };

  const headerH = rowHeight(cells(header, true));
  const titleH = 22;

  if (!model.sections.length) {
    for (const line of wrap("There is nothing to show: you may not open any of the lists this report counts, or their features are switched off.", regular, 10, CONTENT_W)) {
      text(line, X, 10);
      y -= 14;
    }
  }

  for (const section of model.sections) {
    const firstH = section.rows.length ? rowHeight(cells(section.rows[0]!)) : 0;
    if (y - titleH - headerH - firstH < bottom) newPage();
    y -= 6;
    text(clean(section.title), X, 12, bold);
    y -= titleH - 6;
    drawRow(header, true);
    for (const row of section.rows) {
      if (y - rowHeight(cells(row)) < bottom) {
        newPage();
        text(clean(`${section.title} (continued)`), X, 12, bold);
        y -= titleH - 6;
        drawRow(header, true);
      }
      drawRow(row, false);
    }
    y -= 14;
  }

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawText(clean(PDF_FOOTER), { x: X, y: 28 + lift, size: 7.5, font: regular, color: GREY });
    const pageText = `Page ${i + 1} of ${pages.length}`;
    p.drawText(pageText, { x: W - X - regular.widthOfTextAtSize(pageText, 7.5), y: 28 + lift, size: 7.5, font: regular, color: GREY });
    if (letterhead) drawLetterheadFooter(p, { regular, bold }, letterhead, { x: X, width: CONTENT_W, orientation: "portrait" });
  });
  return doc.save();
}
