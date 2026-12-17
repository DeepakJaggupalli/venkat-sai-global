/**
 * Pure rules of the photo and scan checker (client-safe, no data access). The limits are our office's own guidance
 * (photo_check.* settings), never an official rule: official portals state their own photo rules and the page tells
 * the worker to follow them. The file is read in the browser only; nothing is uploaded, stored or sent.
 */

export const PHOTO_CHECK_MODES = ["photo", "scan"] as const;
export type PhotoCheckMode = (typeof PHOTO_CHECK_MODES)[number];

/** File types each mode accepts (a PDF scan gets the type and file-size checks only: its pixels cannot be read). */
export const PHOTO_TYPES = {
  photo: ["image/jpeg", "image/png"],
  scan: ["image/jpeg", "image/png", "application/pdf"],
} as const satisfies Record<PhotoCheckMode, readonly string[]>;

/** The `accept` attribute of the file input in a mode. */
export function acceptFor(mode: PhotoCheckMode): string {
  return PHOTO_TYPES[mode].join(",");
}

/** The four photo_check.* settings, read on the server and passed to the checker. */
export type PhotoLimits = { photoMinPx: number; photoMaxKb: number; scanMinPx: number; scanMaxKb: number };

export type PhotoCheckStatus = "ok" | "warn" | "problem";

/** What the browser could read of the chosen file. width/height are null for a PDF or a picture it could not open. */
export type PhotoFileFacts = { type: string; sizeBytes: number; width: number | null; height: number | null; unreadable: boolean };

export const PHOTO_REASONS = [
  "type_ok",
  "type_bad",
  "size_ok",
  "size_big",
  "size_empty",
  "pixels_ok",
  "pixels_small",
  "scan_pixels_small",
  "pdf_pixels",
  "unreadable",
  "upright",
  "landscape",
  "scan_orientation",
] as const;
export type PhotoReason = (typeof PHOTO_REASONS)[number];

export const PHOTO_CHECK_KEYS = ["type", "size", "pixels", "orientation"] as const;
export type PhotoCheckKey = (typeof PHOTO_CHECK_KEYS)[number];

export type PhotoCheck = { key: PhotoCheckKey; status: PhotoCheckStatus; reason: PhotoReason };
export type PhotoCheckResult = { checks: PhotoCheck[]; overall: PhotoCheckStatus };

const RANK: Record<PhotoCheckStatus, number> = { ok: 0, warn: 1, problem: 2 };

/** Smallest side in pixels and largest file size in KB for a mode. */
export function limitsFor(mode: PhotoCheckMode, limits: PhotoLimits): { minPx: number; maxKb: number } {
  return mode === "photo" ? { minPx: limits.photoMinPx, maxKb: limits.photoMaxKb } : { minPx: limits.scanMinPx, maxKb: limits.scanMaxKb };
}

/**
 * Each check as ok / warn / problem with a reason key:
 * - type: JPEG or PNG (a scan may also be a PDF);
 * - size: more than 0 bytes and at most maxKb;
 * - pixels: a photo needs width and height >= minPx (problem); a scan's short side below minPx may be hard to read
 *   (warn); a PDF is not measured (warn: check it opens clearly);
 * - orientation: a photo should be upright (portrait or square, warn when wider than tall); any way round for a scan.
 */
export function checkPhotoFile(mode: PhotoCheckMode, file: PhotoFileFacts, limits: PhotoLimits): PhotoCheckResult {
  const { minPx, maxKb } = limitsFor(mode, limits);
  const typeOk = (PHOTO_TYPES[mode] as readonly string[]).includes(file.type);
  const checks: PhotoCheck[] = [{ key: "type", status: typeOk ? "ok" : "problem", reason: typeOk ? "type_ok" : "type_bad" }];

  if (file.sizeBytes <= 0) checks.push({ key: "size", status: "problem", reason: "size_empty" });
  else if (file.sizeBytes > maxKb * 1024) checks.push({ key: "size", status: "problem", reason: "size_big" });
  else checks.push({ key: "size", status: "ok", reason: "size_ok" });

  if (typeOk && file.type === "application/pdf") {
    checks.push({ key: "pixels", status: "warn", reason: "pdf_pixels" });
  } else if (typeOk && (file.unreadable || file.width === null || file.height === null)) {
    checks.push({ key: "pixels", status: "problem", reason: "unreadable" });
  } else if (typeOk && file.width !== null && file.height !== null) {
    const { width, height } = file;
    if (mode === "photo") {
      const big = width >= minPx && height >= minPx;
      checks.push({ key: "pixels", status: big ? "ok" : "problem", reason: big ? "pixels_ok" : "pixels_small" });
      checks.push({ key: "orientation", status: width > height ? "warn" : "ok", reason: width > height ? "landscape" : "upright" });
    } else {
      const big = Math.min(width, height) >= minPx;
      checks.push({ key: "pixels", status: big ? "ok" : "warn", reason: big ? "pixels_ok" : "scan_pixels_small" });
      checks.push({ key: "orientation", status: "ok", reason: "scan_orientation" });
    }
  }

  const overall = checks.reduce<PhotoCheckStatus>((worst, c) => (RANK[c.status] > RANK[worst] ? c.status : worst), "ok");
  return { checks, overall };
}

/** File size for people: "850 KB" / "1.4 MB" (KB = 1024 bytes, as the settings count). */
export function formatFileSize(bytes: number, intlLocale: string): string {
  const kb = bytes / 1024;
  const number = (value: number, digits: number) => new Intl.NumberFormat(intlLocale, { maximumFractionDigits: digits }).format(value);
  return kb >= 1024 ? `${number(kb / 1024, 1)} MB` : `${number(Math.max(1, Math.round(kb)), 0)} KB`;
}
