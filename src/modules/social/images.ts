import "server-only";

import { and, eq, isNull, sql } from "drizzle-orm";
import sharp from "sharp";

import { db } from "@/db";
import { files } from "@/db/schema";
import { absoluteUrl } from "@/lib/env";
import { logger } from "@/lib/logger";
import { fileUrl, getFile, openFileContent, storeFile, type FileRow } from "@/modules/files";
import { getSetting } from "@/modules/settings";

import type { SocialImageSize } from "./types";

/**
 * Pictures for social posts: the poster (a public picture from the media library) padded, never cropped, to the
 * sizes the channels accept, as a JPEG. Prepared pictures are public files (purpose social_image) so Facebook,
 * Instagram and Telegram can fetch them by URL; the same source, size and background is stored once and reused.
 */

/** Pixel sizes per picture size (feed 4:5 and story 9:16 are what Instagram accepts; landscape 1.91:1 for link sites). */
export const SOCIAL_IMAGE_PIXELS: Record<SocialImageSize, { width: number; height: number }> = {
  feed: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
  landscape: { width: 1200, height: 628 },
};

/** A picture problem in plain English (safe for the Posted to log). `retryable` = may work later. */
export class SocialImageError extends Error {
  readonly retryable: boolean;
  constructor(message: string, retryable = false) {
    super(message);
    this.name = "SocialImageError";
    this.retryable = retryable;
  }
}

const RASTER_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
/** Decompression-bomb guard, as in the files module. */
const MAX_INPUT_PIXELS = 100_000_000;
/** Instagram's limit for a JPEG is 8 MB. */
const MAX_BYTES = 8 * 1024 * 1024;
const HEX_COLOUR = /^#[0-9a-f]{6}$/i;

async function backgroundColour(): Promise<string> {
  const value = (await getSetting("social.image_background")).trim();
  return HEX_COLOUR.test(value) ? value.toLowerCase() : "#ffffff";
}

/** The source picture: only a public raster picture that passed the upload checks. */
async function postableSource(sourceFileId: string): Promise<FileRow> {
  const file = await getFile(sourceFileId);
  if (!file) throw new SocialImageError("The picture was deleted. Add a poster or cover picture again.");
  if (file.visibility !== "public") throw new SocialImageError("The picture is private. Only public pictures from the media library can be posted.");
  if (!RASTER_TYPES.has(file.mimeType)) throw new SocialImageError("Only JPG, PNG or WebP pictures can be posted (not PDF or SVG).");
  // "error" = the scanner was not reachable; the files module scans the file again in the background.
  if (file.scanStatus === "pending" || file.scanStatus === "error") throw new SocialImageError("The picture is still being checked. It will be tried again.", true);
  if (file.scanStatus === "infected") throw new SocialImageError("The picture did not pass the security check and cannot be posted.");
  return file;
}

async function sourceBytes(file: FileRow): Promise<Buffer> {
  const content = await openFileContent(file, null);
  if (!content) throw new SocialImageError("The picture file is missing from storage. Upload it again.");
  return Buffer.from(await new Response(content.body).arrayBuffer());
}

async function encode(data: Buffer, size: SocialImageSize, background: string): Promise<Buffer> {
  const { width, height } = SOCIAL_IMAGE_PIXELS[size];
  try {
    for (const quality of [85, 72]) {
      const out = await sharp(data, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", autoOrient: true, pages: 1 })
        .flatten({ background })
        .resize(width, height, { fit: "contain", background })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer();
      if (out.byteLength <= MAX_BYTES) return out;
    }
  } catch (error) {
    logger.warn("social: picture could not be converted", { size, error });
    throw new SocialImageError("We could not read the picture. Upload it again as JPG or PNG.");
  }
  throw new SocialImageError("The picture is too large to post. Upload a smaller JPG or PNG.");
}

/** The same picture as JPEG bytes without storing it (share kit downloads). */
export async function renderSocialImage(sourceFileId: string, size: SocialImageSize): Promise<Buffer> {
  const [file, background] = await Promise.all([postableSource(sourceFileId), backgroundColour()]);
  return encode(await sourceBytes(file), size, background);
}

/** Store the poster padded (never cropped) to `size` as a public JPEG (purpose social_image); returns the file id and its absolute URL. */
export async function prepareSocialImage(sourceFileId: string, size: SocialImageSize): Promise<{ fileId: string; url: string }> {
  // Checked first, also before a reuse: the source may have been made private or deleted since.
  const [source, background] = await Promise.all([postableSource(sourceFileId), backgroundColour()]);
  const [existing] = await db
    .select()
    .from(files)
    .where(
      and(
        eq(files.purpose, "social_image"),
        isNull(files.deletedAt),
        eq(files.visibility, "public"),
        sql`${files.metadata}->>'sourceFileId' = ${source.id}`,
        sql`${files.metadata}->>'size' = ${size}`,
        sql`${files.metadata}->>'background' = ${background}`,
      ),
    )
    .limit(1);
  if (existing) return { fileId: existing.id, url: absoluteUrl(fileUrl(existing)) };

  const file = await storeFile({
    data: await encode(await sourceBytes(source), size, background),
    originalName: `social-${size}.jpg`,
    declaredMimeType: "image/jpeg",
    purpose: "social_image",
    visibility: "public",
    ownerUserId: null,
    metadata: { size, sourceFileId: source.id, background },
  });
  return { fileId: file.id, url: absoluteUrl(fileUrl(file)) };
}

/** A picture prepared on an earlier try, when it is still public and of the wanted size. */
export async function reusablePreparedImage(fileId: string | null, size: SocialImageSize): Promise<{ fileId: string; url: string } | null> {
  if (!fileId) return null;
  const file = await getFile(fileId);
  if (!file || file.visibility !== "public" || file.purpose !== "social_image" || file.metadata?.size !== size) return null;
  return { fileId: file.id, url: absoluteUrl(fileUrl(file)) };
}
