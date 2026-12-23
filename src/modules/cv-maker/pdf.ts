import "server-only";

import { PDFDocument, rgb, StandardFonts } from "pdf-lib";

import { makeWinAnsiSanitizer, renderResumePdf } from "@/modules/resume-service/render/pdf";
import { getSetting } from "@/modules/settings";

import type { CvMakerDetails } from "./schemas";

const FOOTER_SIZE = 8;
const FOOTER_Y = 24;

/**
 * The worker's CV as PDF: the paid resume service's renderer (office layout, passport table, experience abroad and
 * in India, declaration), never a copy of it. English only (employers read English; the renderer folds anything the
 * standard fonts cannot print). The setting `cv_maker.footer_text` (blank = none) is printed small at the foot of
 * the last page.
 */
export async function makeCvPdf(details: CvMakerDetails, photoJpeg: Uint8Array | null): Promise<Uint8Array> {
  const [bytes, footer] = await Promise.all([renderResumePdf(details, { photoJpeg }), getSetting("cv_maker.footer_text")]);
  const text = footer.trim().replace(/\s+/g, " ");
  if (!text) return bytes;

  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  const line = makeWinAnsiSanitizer(font)(text);
  const page = doc.getPages().at(-1);
  if (!page) return bytes;
  const width = font.widthOfTextAtSize(line, FOOTER_SIZE);
  page.drawText(line, { x: Math.max(24, (page.getWidth() - width) / 2), y: FOOTER_Y, size: FOOTER_SIZE, font, color: rgb(0.25, 0.25, 0.25) });
  return doc.save();
}
