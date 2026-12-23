/**
 * Pure image maths of the document scanner (no DOM, no network): straighten a page from its four corners with a
 * perspective transform (homography, inverse mapping, bilinear sampling), turn it in quarter turns, and adjust
 * brightness, contrast and black and white. Works on ImageData-shaped pixels so the browser hands them straight in.
 */

export type Point = { x: number; y: number };
/** Corners in order: top left, top right, bottom right, bottom left. */
export type Quad = [Point, Point, Point, Point];
export type Pixels = { data: Uint8ClampedArray; width: number; height: number };
export type OutputPixels = { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number };
export type Adjustments = { brightness: number; contrast: number; grayscale: boolean };

/** The whole picture, as fractions (0..1) of its width and height. */
export const FULL_QUAD: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export const NO_ADJUSTMENTS: Adjustments = { brightness: 0, contrast: 0, grayscale: false };

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Keeps a corner inside the picture. */
export function clampPoint(p: Point): Point {
  return { x: clamp01(p.x), y: clamp01(p.y) };
}

/** Fractions (0..1) to pixels of a picture of the given size. */
export function scaleQuad(quad: Quad, width: number, height: number): Quad {
  return quad.map((p) => ({ x: p.x * width, y: p.y * height })) as Quad;
}

/** The corners seen from a page turned clockwise `quarterTurns` times (the new top left is the old bottom left). */
export function turnQuad(quad: Quad, quarterTurns: number): Quad {
  const k = ((quarterTurns % 4) + 4) % 4;
  return [0, 1, 2, 3].map((i) => quad[(i + 4 - k) % 4]!) as Quad;
}

/** The straightened page size: the mean length of opposite edges, in the quad's units. */
export function quadSize(quad: Quad): { width: number; height: number } {
  const [tl, tr, br, bl] = quad;
  return { width: (distance(tl, tr) + distance(bl, br)) / 2, height: (distance(tl, bl) + distance(tr, br)) / 2 };
}

/** The output size: the page's own size, made smaller (never bigger) so its longest side is at most `longSide`. */
export function targetSize(quad: Quad, longSide: number): { width: number; height: number } {
  const size = quadSize(quad);
  const longest = Math.max(size.width, size.height, 1);
  const scale = Math.min(1, longSide / longest);
  return { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) };
}

/** Solves A·x = b (n×n) by Gaussian elimination with partial pivoting; null when the corners are degenerate. */
function solve(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r;
    if (Math.abs(m[pivot]![col]!) < 1e-10) return null;
    [m[col], m[pivot]] = [m[pivot]!, m[col]!];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = m[r]![col]! / m[col]![col]!;
      for (let c = col; c <= n; c++) m[r]![c]! -= factor * m[col]![c]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/**
 * The 3×3 homography (row-major, last entry 1) taking the rectangle 0..width × 0..height onto `quad`: for an output
 * pixel (u, v) it gives the source point, so every output pixel is filled (inverse mapping).
 */
export function rectToQuad(width: number, height: number, quad: Quad): number[] | null {
  const from: Point[] = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
  const a: number[][] = [];
  const b: number[] = [];
  from.forEach(({ x: u, y: v }, i) => {
    const { x, y } = quad[i]!;
    a.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);
    a.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  });
  const h = solve(a, b);
  return h ? [...h, 1] : null;
}

/**
 * Straightens the page inside `quad` (source pixel coordinates) into a width × height picture. Bilinear sampling,
 * edges clamped; null when the corners do not make a page (for example three on one line).
 */
export function warpQuad(source: Pixels, quad: Quad, width: number, height: number): OutputPixels | null {
  const h = rectToQuad(width, height, quad);
  if (!h) return null;
  const [h0, h1, h2, h3, h4, h5, h6, h7] = h as [number, number, number, number, number, number, number, number];
  const { data: src, width: sw, height: sh } = source;
  const out = new Uint8ClampedArray(width * height * 4);
  const maxX = sw - 1;
  const maxY = sh - 1;
  for (let v = 0; v < height; v++) {
    const vc = v + 0.5;
    for (let u = 0; u < width; u++) {
      const uc = u + 0.5;
      const w = h6 * uc + h7 * vc + 1;
      const x = Math.min(maxX, Math.max(0, (h0 * uc + h1 * vc + h2) / w - 0.5));
      const y = Math.min(maxY, Math.max(0, (h3 * uc + h4 * vc + h5) / w - 0.5));
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const x1 = Math.min(maxX, x0 + 1);
      const y1 = Math.min(maxY, y0 + 1);
      const fx = x - x0;
      const fy = y - y0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const o = (v * width + u) * 4;
      for (let c = 0; c < 3; c++) {
        const top = src[i00 + c]! + (src[i10 + c]! - src[i00 + c]!) * fx;
        const bottom = src[i01 + c]! + (src[i11 + c]! - src[i01 + c]!) * fx;
        out[o + c] = top + (bottom - top) * fy;
      }
      out[o + 3] = 255;
    }
  }
  return { data: out, width, height };
}

/**
 * Brightness and contrast (each -100..100, 0 = unchanged) and black and white (grey levels) applied in place.
 * One lookup table for all three channels keeps it fast on phones.
 */
export function adjustPixels(pixels: Pixels, adjustments: Adjustments): void {
  const { brightness, contrast, grayscale } = adjustments;
  if (!brightness && !contrast && !grayscale) return;
  const factor = (100 + Math.min(100, Math.max(-100, contrast))) / 100;
  const shift = Math.min(100, Math.max(-100, brightness)) * 1.28;
  const table = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) table[i] = (i - 128) * factor + 128 + shift;
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    if (grayscale) {
      const grey = table[Math.round(0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!)]!;
      data[i] = grey;
      data[i + 1] = grey;
      data[i + 2] = grey;
    } else {
      data[i] = table[data[i]!]!;
      data[i + 1] = table[data[i + 1]!]!;
      data[i + 2] = table[data[i + 2]!]!;
    }
  }
}
