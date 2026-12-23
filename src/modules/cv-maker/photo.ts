import "server-only";

import sharp from "sharp";

import { getFile, openFileContent } from "@/modules/files";

import { CV_PHOTO_MAX_BYTES } from "./schemas";

/**
 * Passport-size photo for the CV, converted in memory exactly like the paid resume service (rotate, 420x540 cover,
 * white background, JPEG 85). Nothing is written to storage.
 */
async function toCvJpeg(bytes: Uint8Array): Promise<Uint8Array | null> {
  try {
    const image = sharp(bytes, { failOn: "none" });
    const { format } = await image.metadata();
    if (format !== "jpeg" && format !== "png") return null;
    const jpeg = await image.rotate().resize({ width: 420, height: 540, fit: "cover" }).flatten({ background: "#ffffff" }).jpeg({ quality: 85 }).toBuffer();
    return new Uint8Array(jpeg);
  } catch {
    return null;
  }
}

export type PhotoResult = { ok: true; jpeg: Uint8Array | null } | { ok: false; reason: "too_large" | "unreadable" };

/** A photo posted with the form (JPG or PNG, up to CV_PHOTO_MAX_BYTES). No file = no photo. */
export async function photoFromUpload(value: FormDataEntryValue | null): Promise<PhotoResult> {
  if (!(value instanceof File) || value.size === 0) return { ok: true, jpeg: null };
  if (value.size > CV_PHOTO_MAX_BYTES) return { ok: false, reason: "too_large" };
  const jpeg = await toCvJpeg(new Uint8Array(await value.arrayBuffer()));
  return jpeg ? { ok: true, jpeg } : { ok: false, reason: "unreadable" };
}

/**
 * The People Portal profile photo (the caller passes the candidate's own `photoFileId`, never an id from the form).
 * Missing, infected or unreadable = no photo.
 */
export async function photoFromProfile(fileId: string | null): Promise<Uint8Array | null> {
  if (!fileId) return null;
  const file = await getFile(fileId);
  if (!file || file.scanStatus === "infected") return null;
  const content = await openFileContent(file, null);
  if (!content) return null;
  return toCvJpeg(new Uint8Array(await new Response(content.body).arrayBuffer()));
}
