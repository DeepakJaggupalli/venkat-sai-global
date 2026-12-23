import "server-only";

/**
 * The test record printed as page 2 of the trade test certificate (assessments.test_record_print). The documents
 * module calls `testRecordAnnexFor` while rendering a trade test certificate and passes the result to
 * `renderDocumentPdf`, which calls `drawTestRecordAnnex` after page one. Everything printed is what staff typed; the
 * page always carries the Venkat Sai label and the fixed disclaimer from code (no setting can remove them).
 */
import { and, desc, eq } from "drizzle-orm";
import { degrees, rgb, StandardFonts, type PDFDocument, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { toBuffer } from "qrcode";

import { BRAND } from "@/config/site";
import { db } from "@/db";
import { issuedDocuments } from "@/db/schema";
import { logger } from "@/lib/logger";
import { parseDocumentContent, printDate } from "@/modules/documents/content";
import { getFile, openFileContent } from "@/modules/files";
import { makeWinAnsiSanitizer } from "@/modules/resume-service/render/pdf";
import { getSetting } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { formatMm, methodName, RESULT_LABELS, TEST_RECORD_DISCLAIMER, testRecordLabel, type SkillTestMethod, type SkillTestResult } from "./labels";
import { loadAssessmentFacts, loadRecord } from "./queries";

/** Largest photo read for printing (bytes); bigger originals are skipped rather than bloating the PDF. */
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

export type TestRecordAnnex = {
  pageTitle: string;
  holderName: string;
  assessmentCode: string;
  trade: string;
  process: string | null;
  position: string | null;
  procedureReference: string | null;
  couponNumber: string | null;
  baseMaterial: string | null;
  thicknessMm: number | null;
  pipeDiameterMm: number | null;
  fillerMaterial: string | null;
  inspectorName: string | null;
  inspectedOn: string | null;
  checks: { method: SkillTestMethod; methodOther: string | null; result: SkillTestResult; reportNumber: string | null; inspectorName: string | null; inspectedOn: string | null; remarks: string | null }[];
  photo: { bytes: Uint8Array; type: "image/png" | "image/jpeg" } | null;
};

export type TestRecordAnnexMeta = { code: string; verifyUrl: string; verificationCodeDisplay: string; draft: boolean };

async function loadPhoto(fileId: string): Promise<TestRecordAnnex["photo"]> {
  const file = await getFile(fileId);
  if (!file || file.scanStatus === "infected" || (file.mimeType !== "image/png" && file.mimeType !== "image/jpeg") || file.sizeBytes > MAX_PHOTO_BYTES) return null;
  const content = await openFileContent(file, null);
  if (!content) return null;
  return { bytes: new Uint8Array(await new Response(content.body).arrayBuffer()), type: file.mimeType };
}

/**
 * The page-2 data for a trade test certificate's assessment, or null: printing switched off, no record, the record
 * not marked to print, or no trade test certificate for the assessment. The photo only with
 * assessments.test_record_photo_print. Never throws: a record problem is logged and the certificate prints alone.
 */
export async function testRecordAnnexFor(skillAssessmentId: string): Promise<TestRecordAnnex | null> {
  try {
    const on = await enabledFeatures();
    if (!on.has("assessments.test_record_print")) return null;
    const [assessment, loaded, [doc]] = await Promise.all([
      loadAssessmentFacts(skillAssessmentId),
      loadRecord(skillAssessmentId),
      db
        .select({ holderName: issuedDocuments.holderName, content: issuedDocuments.content, kind: issuedDocuments.kind })
        .from(issuedDocuments)
        .where(and(eq(issuedDocuments.skillAssessmentId, skillAssessmentId), eq(issuedDocuments.kind, "trade_test_certificate")))
        .orderBy(desc(issuedDocuments.createdAt))
        .limit(1),
    ]);
    if (!assessment || !loaded || !loaded.record.printOnCertificate || !doc) return null;
    const { record, inspections } = loaded;
    const printPhoto = on.has("assessments.test_record_photo_print") && record.printPhotoFileId && record.photoFileIds.includes(record.printPhotoFileId) ? record.printPhotoFileId : null;
    const [title, photo] = await Promise.all([
      getSetting("test_records.page_title"),
      printPhoto
        ? loadPhoto(printPhoto).catch((error: unknown) => {
            logger.warn("test records: photo could not be read for printing", { error });
            return null;
          })
        : Promise.resolve(null),
    ]);
    return {
      pageTitle: String(title ?? "").trim() || "Test record",
      holderName: parseDocumentContent(doc.content, { holderName: doc.holderName, kind: doc.kind }).holderName,
      assessmentCode: assessment.code,
      trade: assessment.trade,
      process: assessment.process,
      position: assessment.position,
      procedureReference: assessment.standardReference,
      couponNumber: record.couponNumber,
      baseMaterial: record.baseMaterial,
      thicknessMm: record.thicknessMm,
      pipeDiameterMm: record.pipeDiameterMm,
      fillerMaterial: record.fillerMaterial,
      inspectorName: record.inspectorName,
      inspectedOn: record.inspectedOn,
      checks: inspections.map((i) => ({ method: i.method, methodOther: i.methodOther, result: i.result, reportNumber: i.reportNumber, inspectorName: i.inspectorName, inspectedOn: i.inspectedOn, remarks: i.remarks })),
      photo,
    };
  } catch (error) {
    logger.warn("test records: the test record page could not be prepared; the certificate prints without it", { error });
    return null;
  }
}

// ---------------------------------------------------------------------------
// Drawing (A4 landscape, same frame colours as page one)
// ---------------------------------------------------------------------------

const INK = rgb(0.04, 0.04, 0.045);
const ACCENT = rgb(0.012, 0.412, 0.631);
const ACCENT_SOFT = rgb(0.878, 0.949, 0.996);
const GREY = rgb(0.36, 0.36, 0.4);
const RULE = rgb(0.82, 0.83, 0.86);
const WATERMARK = rgb(0.85, 0.85, 0.87);
const W = 841.89;
const H = 595.28;
const X = 56;
const CW = W - 2 * X;

/** Cuts text to fit the width, ending with "..." when cut. */
function fit(text: string, font: PDFFont, size: number, maxWidth: number): string {
  if (font.widthOfTextAtSize(text, size) <= maxWidth) return text;
  let cut = text.length;
  while (cut > 1 && font.widthOfTextAtSize(`${text.slice(0, cut)}...`, size) > maxWidth) cut--;
  return `${text.slice(0, cut)}...`;
}

/** Up to `max` lines; the last one is cut with "..." when the text is longer. */
function lines(text: string, font: PDFFont, size: number, maxWidth: number, max: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  if (max <= 1) return [fit(words.join(" "), font, size, maxWidth)];
  const out: string[] = [];
  let current = "";
  for (let i = 0; i < words.length; i++) {
    const next = current ? `${current} ${words[i]}` : words[i]!;
    if (font.widthOfTextAtSize(next, size) <= maxWidth || !current) {
      current = next;
      continue;
    }
    out.push(current);
    current = words[i]!;
    if (out.length === max - 1) {
      out.push(fit(words.slice(i).join(" "), font, size, maxWidth));
      return out;
    }
  }
  if (current) out.push(fit(current, font, size, maxWidth));
  return out.slice(0, max);
}

function drawWatermark(page: PDFPage, font: PDFFont): void {
  const text = "DRAFT - NOT APPROVED";
  const size = 70;
  const w = font.widthOfTextAtSize(text, size);
  const a = (28 * Math.PI) / 180;
  page.drawText(text, { x: W / 2 - (w / 2) * Math.cos(a), y: H / 2 - (w / 2) * Math.sin(a), size, font, color: WATERMARK, rotate: degrees(28), opacity: 0.6 });
}

async function embedPhoto(doc: PDFDocument, photo: TestRecordAnnex["photo"]): Promise<PDFImage | null> {
  if (!photo) return null;
  try {
    return photo.type === "image/png" ? await doc.embedPng(photo.bytes) : await doc.embedJpg(photo.bytes);
  } catch {
    return null; // A damaged image never blocks the certificate; the page prints without it.
  }
}

/** Draws the test record page after the certificate (one A4 landscape page). */
export async function drawTestRecordAnnex(doc: PDFDocument, annex: TestRecordAnnex, meta: TestRecordAnnexMeta): Promise<void> {
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const clean = makeWinAnsiSanitizer(sans);
  const t = (s: string | null | undefined) => clean(s?.trim() || "-");
  const page = doc.addPage([W, H]);

  page.drawRectangle({ x: 16, y: 16, width: W - 32, height: H - 32, borderColor: INK, borderWidth: 3 });
  page.drawRectangle({ x: 26, y: 26, width: W - 52, height: H - 52, borderColor: ACCENT, borderWidth: 1 });
  if (meta.draft) drawWatermark(page, bold);

  // Heading: brand, the page title (setting), the Venkat Sai label.
  let y = H - 56;
  page.drawText(clean(BRAND.name.toUpperCase()), { x: X, y, size: 9, font: bold, color: ACCENT });
  const certNo = clean(`Certificate No: ${meta.code}`);
  page.drawText(certNo, { x: W - X - sans.widthOfTextAtSize(certNo, 9), y, size: 9, font: sans, color: GREY });
  y -= 26;
  page.drawText(fit(clean(annex.pageTitle), bold, 20, CW), { x: X, y, size: 20, font: bold, color: INK });
  y -= 16;
  page.drawText(fit(clean(testRecordLabel(annex.procedureReference)), sans, 9, CW), { x: X, y, size: 9, font: sans, color: GREY });
  y -= 10;
  page.drawLine({ start: { x: X, y }, end: { x: W - X, y }, thickness: 1, color: ACCENT });

  // Facts: label above value, in a grid; the printed photo (if any) on the right.
  const photo = await embedPhoto(doc, annex.photo);
  const photoBox = { w: 150, h: 110 };
  const factsWidth = photo ? CW - photoBox.w - 16 : CW;
  const cols = photo ? 3 : 4;
  const colW = factsWidth / cols;
  const facts: [string, string][] = [
    ["Holder", t(annex.holderName)],
    ["Trade", t(annex.trade)],
    ["Assessment", t(annex.assessmentCode)],
    ["Process", t(annex.process)],
    ["Position", t(annex.position)],
    ["Procedure reference", t(annex.procedureReference)],
    ["Coupon number", t(annex.couponNumber)],
    ["Base material", t(annex.baseMaterial)],
    ["Thickness", t(formatMm(annex.thicknessMm))],
    ["Pipe diameter", annex.pipeDiameterMm != null ? t(formatMm(annex.pipeDiameterMm)) : "Plate"],
    ["Filler / electrode", t(annex.fillerMaterial)],
    ["Inspector", t(annex.inspectorName)],
    ["Inspected on", t(printDate(annex.inspectedOn))],
  ];
  const factsTop = y - 18;
  const rowH = 22;
  facts.forEach(([label, value], i) => {
    const fx = X + (i % cols) * colW;
    const fy = factsTop - Math.floor(i / cols) * rowH;
    page.drawText(label, { x: fx, y: fy, size: 7.5, font: sans, color: GREY });
    page.drawText(fit(value, bold, 9.5, colW - 10), { x: fx, y: fy - 11, size: 9.5, font: bold, color: INK });
  });
  const factsBottom = factsTop - Math.ceil(facts.length / cols) * rowH;
  if (photo) {
    const scale = Math.min(photoBox.w / photo.width, photoBox.h / photo.height, 1);
    const pw = photo.width * scale;
    const ph = photo.height * scale;
    const px = W - X - photoBox.w + (photoBox.w - pw) / 2;
    page.drawImage(photo, { x: px, y: factsTop + 8 - ph, width: pw, height: ph });
    page.drawRectangle({ x: px, y: factsTop + 8 - ph, width: pw, height: ph, borderColor: RULE, borderWidth: 0.6 });
    const caption = "Test piece photo";
    page.drawText(caption, { x: W - X - photoBox.w / 2 - sans.widthOfTextAtSize(caption, 7) / 2, y: factsTop - ph - 2, size: 7, font: sans, color: GREY });
  }

  // Checks table.
  const columns = [
    { header: "Check", width: 150 },
    { header: "Result", width: 70 },
    { header: "Report No", width: 100 },
    { header: "Inspector", width: 120 },
    { header: "Date", width: 80 },
    { header: "Remarks", width: CW - 520 },
  ];
  let ty = Math.min(factsBottom, photo ? factsTop - photoBox.h - 6 : factsBottom) - 14;
  page.drawText("Checks on the test piece", { x: X, y: ty, size: 11, font: bold, color: INK });
  ty -= 8;
  const tableBottom = 132;
  const headH = 18;
  page.drawRectangle({ x: X, y: ty - headH, width: CW, height: headH, color: ACCENT_SOFT });
  let cx = X;
  for (const c of columns) {
    page.drawText(c.header, { x: cx + 5, y: ty - 12.5, size: 8, font: bold, color: INK });
    cx += c.width;
  }
  ty -= headH;
  if (!annex.checks.length) {
    page.drawText("No checks were recorded.", { x: X + 5, y: ty - 14, size: 9, font: sans, color: GREY });
  } else {
    const rows = annex.checks.map((c) => [
      t(methodName(c.method, c.methodOther)),
      RESULT_LABELS[c.result],
      t(c.reportNumber),
      t(c.inspectorName ?? annex.inspectorName),
      t(printDate(c.inspectedOn ?? annex.inspectedOn)),
      clean(c.remarks?.trim() ?? ""),
    ]);
    const size = 8.5;
    const lead = 10;
    const twoLines = rows.reduce((sum, r) => sum + (lines(r[5]!, sans, size, columns[5]!.width - 10, 2).length > 1 ? 1 : 0), 0);
    const room = ty - tableBottom;
    // Rows tighten when many, and remarks wrap to two lines only while everything still fits.
    const base = rows.length * 16 <= room ? 16 : 14;
    const allowTwo = rows.length * base + twoLines * lead <= room;
    for (const r of rows) {
      const remark = lines(r[5]!, sans, size, columns[5]!.width - 10, allowTwo ? 2 : 1);
      const h = base + (remark.length > 1 ? lead : 0);
      let rx = X;
      r.forEach((cell, i) => {
        const width = columns[i]!.width - 10;
        if (i === 5) remark.forEach((l, li) => page.drawText(l, { x: rx + 5, y: ty - 11.5 - li * lead, size, font: sans, color: INK }));
        else page.drawText(fit(cell, i === 1 ? bold : sans, size, width), { x: rx + 5, y: ty - 11.5, size, font: i === 1 ? bold : sans, color: INK });
        rx += columns[i]!.width;
      });
      ty -= h;
      page.drawLine({ start: { x: X, y: ty }, end: { x: W - X, y: ty }, thickness: 0.5, color: RULE });
    }
  }

  // Footer: the fixed disclaimer, then the verification line and QR like page one.
  page.drawText(fit(TEST_RECORD_DISCLAIMER, bold, 9.5, CW - 90), { x: X, y: 104, size: 9.5, font: bold, color: INK });
  page.drawText(fit(clean("Printed from what Venkat Sai staff recorded at the test. Results are the inspector's findings on this test piece only."), sans, 8, CW - 90), { x: X, y: 90, size: 8, font: sans, color: GREY });
  page.drawText(clean(`Certificate No: ${meta.code} · Verification code ${meta.verificationCodeDisplay}`), { x: X, y: 62, size: 8, font: sans, color: GREY });
  page.drawText(fit(clean(`Check this certificate at ${meta.verifyUrl}`), sans, 8, CW - 90), { x: X, y: 50, size: 8, font: sans, color: GREY });
  const qrPng = await toBuffer(meta.verifyUrl, { margin: 1, width: 300, errorCorrectionLevel: "M", color: { dark: "#0a0a0bff", light: "#ffffffff" } });
  const qr = await doc.embedPng(qrPng);
  page.drawImage(qr, { x: W - X - 62, y: 40, width: 62, height: 62 });
}
