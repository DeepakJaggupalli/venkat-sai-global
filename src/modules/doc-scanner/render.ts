/**
 * Browser side of the scanner (canvas only, no network): read a photo the right way up, keep a compressed copy, and
 * draw a page straightened, turned and adjusted. Pages are kept as JPEG blobs, not canvases, so twenty phone photos
 * do not fill the phone's memory.
 */
import { adjustPixels, scaleQuad, targetSize, turnQuad, warpQuad, type Adjustments, type Quad } from "./warp";

/** A photo kept for one page (already the right way up). */
export type ScanPhoto = { blob: Blob; width: number; height: number };

/** One page of the scan: the photo plus how the worker straightened and adjusted it. */
export type ScanPage = {
  id: string;
  photo: ScanPhoto;
  /** Fractions (0..1) of the photo, in order top left, top right, bottom right, bottom left. */
  corners: Quad;
  /** Quarter turns clockwise. */
  turns: number;
  adjust: Adjustments;
  /** Object URL of a small picture of the finished page (released when the page is removed). */
  thumbUrl: string | null;
};

export class NotAnImageError extends Error {}

const IMAGE_TYPES = /^image\/(jpeg|png|webp|heic|heif|gif|bmp)$/;

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob failed"))), type, quality));
}

function canvasContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("No canvas");
  return context;
}

/** Draws a bitmap (or part of the photo) on a new canvas of the given size, on white. */
export function drawOnCanvas(image: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvasContext(canvas);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  return canvas;
}

/** A size whose longest side is at most `longSide` (never made bigger). */
export function fitLongSide(width: number, height: number, longSide: number): { width: number; height: number } {
  const scale = Math.min(1, longSide / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Reads a photo from the camera or the gallery the right way up (EXIF orientation) and keeps a JPEG copy whose
 * longest side is at most `longSide`. Throws NotAnImageError for anything the browser cannot read as a picture.
 */
export async function loadPhoto(file: File, longSide: number): Promise<ScanPhoto> {
  if (file.type && !IMAGE_TYPES.test(file.type)) throw new NotAnImageError();
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new NotAnImageError();
  }
  try {
    const size = fitLongSide(bitmap.width, bitmap.height, longSide);
    const canvas = drawOnCanvas(bitmap, size.width, size.height);
    return { blob: await canvasToBlob(canvas, "image/jpeg", 0.92), ...size };
  } finally {
    bitmap.close();
  }
}

/** The photo's pixels at a size whose longest side is at most `longSide` (the editor uses a small copy). */
export async function photoPixels(photo: ScanPhoto, longSide = Number.POSITIVE_INFINITY): Promise<ImageData> {
  const bitmap = await createImageBitmap(photo.blob);
  try {
    const size = fitLongSide(bitmap.width, bitmap.height, longSide);
    const canvas = drawOnCanvas(bitmap, size.width, size.height);
    return canvasContext(canvas).getImageData(0, 0, size.width, size.height);
  } finally {
    bitmap.close();
  }
}

/**
 * The finished page as a canvas: straightened from the corners, turned, adjusted, longest side at most `longSide`.
 * Null when the corners do not make a page.
 */
export function renderPage(source: ImageData, page: Pick<ScanPage, "corners" | "turns" | "adjust">, longSide: number): HTMLCanvasElement | null {
  const quad = turnQuad(scaleQuad(page.corners, source.width, source.height), page.turns);
  const size = targetSize(quad, longSide);
  const out = warpQuad(source, quad, size.width, size.height);
  if (!out) return null;
  adjustPixels(out, page.adjust);
  const canvas = document.createElement("canvas");
  canvas.width = out.width;
  canvas.height = out.height;
  canvasContext(canvas).putImageData(new ImageData(out.data, out.width, out.height), 0, 0);
  return canvas;
}

/** The finished page at full size as a high-quality JPEG (the PDF maker makes it smaller when needed). */
export async function renderPageBlob(page: ScanPage, longSide: number): Promise<Blob | null> {
  const canvas = renderPage(await photoPixels(page.photo), page, longSide);
  return canvas ? canvasToBlob(canvas, "image/jpeg", 0.95) : null;
}
