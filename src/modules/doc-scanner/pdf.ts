/**
 * One PDF from the finished pages, kept under the upload size limit, made in the browser with pdf-lib (loaded only
 * when the scanner opens). JPEG quality steps down from 0.85 to 0.5; when even that is too big the pages are made
 * 0.85× smaller and it tries again, until the pages would be too small to read.
 */
import { canvasToBlob, drawOnCanvas, fitLongSide } from "./render";

const QUALITIES = [0.85, 0.75, 0.65, 0.5] as const;
const SCALE_STEP = 0.85;
/** At most five steps smaller (0.85^5 ≈ 0.44: a 1600 px page stays about 700 px); smaller is hard to read. */
const SCALE_ROUNDS = 6;
/** Room for the upload form and the PDF's own structure. */
const HEADROOM_BYTES = 64 * 1024;
const A4: [number, number] = [595.28, 841.89];

export type PdfProgress = { phase: "page"; page: number; total: number } | { phase: "smaller" };

/** The pages cannot fit under the limit even at the lowest quality and smallest size. */
export class ScanTooLargeError extends Error {}

/** Starts loading pdf-lib in the background (the scanner calls it when it opens, so it also works offline later). */
export function preloadPdfLib(): void {
  void import("pdf-lib").catch(() => undefined);
}

/** scan-YYYYMMDD-HHmm.pdf in the phone's own time. */
export function scanFileName(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `scan-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.pdf`;
}

type Jpeg = { bytes: Uint8Array; width: number; height: number };

/** Every page as a JPEG at one quality and scale; null as soon as the total passes the limit. */
async function encodeAll(pages: Blob[], quality: number, scale: number, limit: number, onPage?: (page: number) => void): Promise<Jpeg[] | null> {
  const out: Jpeg[] = [];
  let total = 0;
  for (let i = 0; i < pages.length; i++) {
    onPage?.(i + 1);
    const bitmap = await createImageBitmap(pages[i]!);
    const size = fitLongSide(bitmap.width, bitmap.height, Math.max(bitmap.width, bitmap.height) * scale);
    const canvas = drawOnCanvas(bitmap, size.width, size.height);
    bitmap.close();
    const blob = await canvasToBlob(canvas, "image/jpeg", quality);
    total += blob.size;
    if (total > limit) return null;
    out.push({ bytes: new Uint8Array(await blob.arrayBuffer()), ...size });
  }
  return out;
}

/** A4 pages (turned to landscape for wide pictures), each picture as large as fits and centred. */
async function buildPdf(jpegs: Jpeg[]): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  for (const jpeg of jpegs) {
    const [pageWidth, pageHeight] = jpeg.width > jpeg.height ? [A4[1], A4[0]] : A4;
    const page = doc.addPage([pageWidth, pageHeight]);
    const image = await doc.embedJpg(jpeg.bytes);
    const fit = Math.min(pageWidth / jpeg.width, pageHeight / jpeg.height);
    const width = jpeg.width * fit;
    const height = jpeg.height * fit;
    page.drawImage(image, { x: (pageWidth - width) / 2, y: (pageHeight - height) / 2, width, height });
  }
  return doc.save();
}

/**
 * The PDF file (application/pdf, scan-YYYYMMDD-HHmm.pdf) of the finished pages, at most `maxBytes` minus 64 KB.
 * Throws ScanTooLargeError when it cannot fit.
 */
export async function makeScanPdf(pages: Blob[], opts: { maxBytes: number; onProgress?: (progress: PdfProgress) => void }): Promise<File> {
  const limit = opts.maxBytes - HEADROOM_BYTES;
  let first = true;
  for (let round = 0, scale = 1; round < SCALE_ROUNDS; round++, scale *= SCALE_STEP) {
    for (const quality of QUALITIES) {
      if (!first) opts.onProgress?.({ phase: "smaller" });
      const jpegs = await encodeAll(pages, quality, scale, limit, first ? (page) => opts.onProgress?.({ phase: "page", page, total: pages.length }) : undefined);
      first = false;
      if (!jpegs) continue;
      const bytes = await buildPdf(jpegs);
      if (bytes.byteLength <= limit) return new File([bytes.slice()], scanFileName(), { type: "application/pdf" });
    }
  }
  throw new ScanTooLargeError();
}
