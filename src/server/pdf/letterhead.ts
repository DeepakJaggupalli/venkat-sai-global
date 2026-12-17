import "server-only";

import { LineCapStyle, rgb, type Color, type PDFFont, type PDFPage } from "pdf-lib";

import { BRAND_COLORS, MARK, MARK_SIZE, TILE } from "@/components/brand/logo-geometry";
import { makeWinAnsiSanitizer } from "@/modules/resume-service/render/pdf";

/**
 * The one letterhead (Wave 9 m5) shared by certificates, letters, day packs, shortlist PDFs and reports. Each renderer
 * keeps its own layout and fonts and calls these helpers instead of its own header and footer only when it is given a
 * letterhead (src/modules/branding/letterhead.ts loads it, null while the switches are off). The logo mark is drawn as
 * vectors from the same geometry as the website logo, text goes through the WinAnsi sanitiser, and every text colour
 * passes WCAG AA on white (ink, grey #5C5C66, accent text tealStrong only). Blank lines are never printed.
 */

export type LetterheadInput = {
  name: string;
  legalEntity: string;
  /** Owner's line under the name ("" = none). */
  tagline: string;
  /** Only a registration the office holds and has checked, as typed by the owner ("" = none). */
  registrationLine: string;
  /** Office phones, email and website ("" while hidden in the settings). */
  contactLine: string;
  address: string;
  footerLine: string;
};

/** The renderer's own sans-serif pair (Helvetica in every renderer that uses the letterhead). */
export type LetterheadFonts = { regular: PDFFont; bold: PDFFont };

export type LetterheadOrientation = "portrait" | "landscape";

export type LetterheadPlacement = {
  x: number;
  /** Top edge of the header. */
  top: number;
  width: number;
  orientation: LetterheadOrientation;
  /** Landscape only: "center" for framed certificates (no rule); "left" is the default. */
  align?: "left" | "center";
  /** A short note printed on the right of the header, e.g. "Printed 17 December 2026". */
  aside?: string;
};

export type LetterheadFooterPlacement = { x: number; width: number; orientation: LetterheadOrientation; /** Baseline of the lowest line. */ bottom?: number };

function hex(color: string): Color {
  const n = Number.parseInt(color.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

const INK = hex(BRAND_COLORS.navy);
const ACCENT_TEXT = hex(BRAND_COLORS.tealStrong);
const GREY = rgb(0.36, 0.36, 0.4);
const FOOT_SIZE = 8;
const FOOT_LEAD = 10;
const FOOT_BOTTOM = 16;

const T = TILE.onLight;
const TILE_PATH = `M${T.rx} 0H${T.size - T.rx}A${T.rx} ${T.rx} 0 0 1 ${T.size} ${T.rx}V${T.size - T.rx}A${T.rx} ${T.rx} 0 0 1 ${T.size - T.rx} ${T.size}H${T.rx}A${T.rx} ${T.rx} 0 0 1 0 ${T.size - T.rx}V${T.rx}A${T.rx} ${T.rx} 0 0 1 ${T.rx} 0Z`;
const { cx, cy, r } = MARK.spark;
const SPARK_PATH = `M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}Z`;

/** The logo mark (tile, horizon arc, path and spark) as vectors, `size` points square, top-left at (x, top). */
function drawMark(page: PDFPage, x: number, top: number, size: number): void {
  const at = { x, y: top, scale: size / MARK_SIZE };
  page.drawSvgPath(TILE_PATH, { ...at, color: hex(T.fill) });
  for (const d of MARK.arcPaths) page.drawSvgPath(d, { ...at, borderColor: hex(BRAND_COLORS.teal), borderWidth: MARK.arcWidth, borderLineCap: LineCapStyle.Round });
  page.drawSvgPath(MARK.pathD, { ...at, borderColor: hex(BRAND_COLORS.white), borderWidth: MARK.pathWidth, borderLineCap: LineCapStyle.Round });
  page.drawSvgPath(SPARK_PATH, { ...at, color: hex(BRAND_COLORS.gold) });
}

/** One line that fits `width`: smaller type down to `min`, then cut with "...". */
function fitLine(text: string, font: PDFFont, size: number, width: number, min: number): { text: string; size: number } {
  let s = size;
  while (s > min && font.widthOfTextAtSize(text, s) > width) s -= 0.5;
  if (font.widthOfTextAtSize(text, s) <= width) return { text, size: s };
  let t = text;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}...`, s) > width) t = t.slice(0, -1);
  return { text: `${t.trimEnd()}...`, size: s };
}

const joinLine = (parts: readonly string[], sep: string) => parts.filter(Boolean).join(sep);

type Pen = { page: PDFPage | null; fonts: LetterheadFonts; clean: (s: string) => string };

function put(pen: Pen, text: string, x: number, y: number, font: PDFFont, size: number, color: Color): void {
  if (pen.page && text) pen.page.drawText(text, { x, y, size, font, color });
}

/** Draws a fitted line left-aligned, right-aligned or centred in [x, x + width]; returns the width used. */
function line(pen: Pen, raw: string, o: { x: number; y: number; width: number; font: PDFFont; size: number; min?: number; color?: Color; align?: "left" | "right" | "center" }): number {
  const fitted = fitLine(pen.clean(raw), o.font, o.size, o.width, o.min ?? o.size - 2);
  if (!fitted.text) return 0;
  const w = o.font.widthOfTextAtSize(fitted.text, fitted.size);
  const x = o.align === "right" ? o.x + o.width - w : o.align === "center" ? o.x + (o.width - w) / 2 : o.x;
  put(pen, fitted.text, x, o.y, o.font, fitted.size, o.color ?? INK);
  return w;
}

function portraitHeader(pen: Pen, input: LetterheadInput, at: LetterheadPlacement): number {
  const { regular, bold } = pen.fonts;
  const S = 34;
  if (pen.page) drawMark(pen.page, at.x, at.top, S);
  const tx = at.x + S + 10;
  const tw = at.width - S - 10;
  const asideW = at.aside ? line(pen, at.aside, { x: tx, y: at.top - 12, width: tw / 2, font: regular, size: 8, color: GREY, align: "right" }) + 12 : 0;
  line(pen, input.name, { x: tx, y: at.top - 13, width: tw - asideW, font: bold, size: 14, min: 10 });
  const sub = input.legalEntity !== input.name ? input.legalEntity : "";
  if (sub) line(pen, sub, { x: tx, y: at.top - 24, width: tw, font: regular, size: 8.5, color: GREY });
  if (input.tagline) line(pen, input.tagline, { x: tx, y: at.top - (sub ? 34 : 24), width: tw, font: regular, size: 8.5, color: ACCENT_TEXT });
  let y = at.top - S;
  if (input.contactLine) {
    y -= 11;
    line(pen, input.contactLine, { x: at.x, y, width: at.width, font: regular, size: 8, min: 6.5, color: GREY });
  }
  const ruleY = y - 8;
  pen.page?.drawRectangle({ x: at.x, y: ruleY - 1.2, width: at.width, height: 1.2, color: ACCENT_TEXT });
  return ruleY - 18;
}

function landscapeHeader(pen: Pen, input: LetterheadInput, at: LetterheadPlacement): number {
  const { regular, bold } = pen.fonts;
  const S = 24;
  if (pen.page) drawMark(pen.page, at.x, at.top, S);
  const tx = at.x + S + 8;
  const tw = at.width - S - 8;
  const contactW = input.contactLine ? line(pen, input.contactLine, { x: tx, y: at.top - 9, width: tw / 2, font: regular, size: 7.5, min: 6, color: GREY, align: "right" }) + 12 : 0;
  const asideW = at.aside ? line(pen, at.aside, { x: tx, y: at.top - 19, width: tw / 2, font: regular, size: 7.5, color: GREY, align: "right" }) + 12 : 0;
  line(pen, input.name, { x: tx, y: at.top - 9, width: tw - contactW, font: bold, size: 11, min: 8 });
  const sub = joinLine([input.legalEntity !== input.name ? input.legalEntity : "", input.tagline], " · ");
  if (sub) line(pen, sub, { x: tx, y: at.top - 19, width: tw - asideW, font: regular, size: 7.5, min: 6, color: GREY });
  const ruleY = at.top - S - 4;
  pen.page?.drawRectangle({ x: at.x, y: ruleY - 1, width: at.width, height: 1, color: ACCENT_TEXT });
  return ruleY - 14;
}

/** Certificates: mark and name centred, then the legal name with the address, then the tagline and contact line. */
function centeredHeader(pen: Pen, input: LetterheadInput, at: LetterheadPlacement): number {
  const { regular, bold } = pen.fonts;
  const S = 22;
  const name = fitLine(pen.clean(input.name), bold, 12, at.width - S - 8, 9);
  const rowW = S + 8 + bold.widthOfTextAtSize(name.text, name.size);
  const startX = at.x + (at.width - rowW) / 2;
  if (pen.page) drawMark(pen.page, startX, at.top, S);
  put(pen, name.text, startX + S + 8, at.top - 15, bold, name.size, INK);
  let y = at.top - S - 12;
  line(pen, joinLine([input.legalEntity !== input.name ? input.legalEntity : "", input.address], ", "), { x: at.x, y, width: at.width, font: regular, size: 8.5, min: 6.5, color: GREY, align: "center" });
  const third = joinLine([input.tagline, input.contactLine], " · ");
  if (third) {
    y -= 11;
    line(pen, third, { x: at.x, y, width: at.width, font: regular, size: 8, min: 6.5, color: GREY, align: "center" });
  }
  return y - 5;
}

/**
 * The letterhead at the top of a page; returns the y the page's own content starts at. `page` null only measures
 * (renderers that paginate ahead of drawing).
 */
export function drawLetterhead(page: PDFPage | null, fonts: LetterheadFonts, input: LetterheadInput, at: LetterheadPlacement): number {
  const pen: Pen = { page, fonts, clean: makeWinAnsiSanitizer(fonts.regular) };
  if (at.orientation === "portrait") return portraitHeader(pen, input, at);
  return at.align === "center" ? centeredHeader(pen, input, at) : landscapeHeader(pen, input, at);
}

/** Address, footer line and registration line (portrait: one line each; landscape: joined on one line). */
function footerLines(input: LetterheadInput, orientation: LetterheadOrientation): string[] {
  const parts = [input.address, input.footerLine, input.registrationLine].filter(Boolean);
  return orientation === "landscape" ? [joinLine(parts, " · ")].filter(Boolean) : parts;
}

/** Height the footer takes above the renderer's usual bottom content (0 when there is nothing to print). */
export function letterheadFooterHeight(input: LetterheadInput, orientation: LetterheadOrientation): number {
  const n = footerLines(input, orientation).length;
  return n ? n * FOOT_LEAD + 6 : 0;
}

/** The letterhead footer at the foot of a page, 8pt grey, lowest line at `bottom`. */
export function drawLetterheadFooter(page: PDFPage, fonts: LetterheadFonts, input: LetterheadInput, at: LetterheadFooterPlacement): void {
  const pen: Pen = { page, fonts, clean: makeWinAnsiSanitizer(fonts.regular) };
  const lines = footerLines(input, at.orientation);
  const bottom = at.bottom ?? FOOT_BOTTOM;
  lines.forEach((text, i) => line(pen, text, { x: at.x, y: bottom + (lines.length - 1 - i) * FOOT_LEAD, width: at.width, font: fonts.regular, size: FOOT_SIZE, min: 6.5, color: GREY }));
}
