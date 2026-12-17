import "server-only";

import { and, inArray, isNotNull, isNull } from "drizzle-orm";
import { PDFDocument, rgb, StandardFonts, type Color, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { toBuffer } from "qrcode";
import sharp from "sharp";

import { BRAND } from "@/config/site";
import { db } from "@/db";
import { candidateProfiles } from "@/db/schema";
import { logger } from "@/lib/logger";
import { A4_PAGE, A6_PAGE, BADGE_CARD, cropMarks, sheetCardOrigins, sheetsOf, singleCardOrigin, type BadgeCard, type Point } from "@/modules/bookings/badges";
import { checkFileAccess, getFiles, openFileContent, type FileRow, type FileViewer } from "@/modules/files";
import type { StaffContext } from "@/modules/identity/authz";
import { makeWinAnsiSanitizer } from "@/modules/resume-service/render/pdf";

/**
 * Day badges PDF (model: src/modules/bookings/badges.ts): an A4 sheet of 8 cards with crop marks, or one card on A6.
 * Standard fonts (WinAnsi): a name the font cannot draw (Telugu, Hindi and other scripts) gets a line to write it by
 * hand, never "?" marks or a transliteration. Photos are People Portal profile photos read through the files module
 * (the staff member's own file access is checked for each), scaled down with sharp first.
 */

export type BadgePhoto = { candidateId: string; userId: string; fileId: string; jpeg: Uint8Array };

/** Pixels of the embedded photo (4x the box, sharp enough for print). */
const PHOTO_PX = { width: 232, height: 272 };
/** Photos read and scaled at the same time. */
const PHOTO_CONCURRENCY = 4;

async function readAll(file: FileRow): Promise<Uint8Array | null> {
  // The 320 px thumbnail when it exists (the original otherwise): enough for a 2.4 cm photo box.
  const content = await openFileContent(file, "thumb");
  if (!content) return null;
  const reader = content.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

async function photoJpeg(viewer: FileViewer, file: FileRow): Promise<Uint8Array | null> {
  if (!file.mimeType.startsWith("image/")) return null;
  if (!(await checkFileAccess(viewer, file)).allowed) return null;
  try {
    const bytes = await readAll(file);
    if (!bytes) return null;
    const jpeg = await sharp(bytes, { failOn: "none" })
      .rotate()
      .resize({ ...PHOTO_PX, fit: "cover", position: "attention" })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer();
    return new Uint8Array(jpeg);
  } catch (error) {
    logger.warn("Day badge: photo could not be read", { fileId: file.id, error });
    return null;
  }
}

/**
 * Profile photos of these candidates (by candidate id): images only, profiles not deleted, each file allowed for the
 * staff member by the files rules. A missing or unreadable photo is left out (the badge shows initials).
 */
export async function loadBadgePhotos(ctx: StaffContext, candidateIds: readonly string[]): Promise<Map<string, BadgePhoto>> {
  const photos = new Map<string, BadgePhoto>();
  const ids = [...new Set(candidateIds)];
  if (!ids.length) return photos;
  const profiles = await db
    .select({ id: candidateProfiles.id, userId: candidateProfiles.userId, photoFileId: candidateProfiles.photoFileId })
    .from(candidateProfiles)
    .where(and(inArray(candidateProfiles.id, ids), isNull(candidateProfiles.deletedAt), isNotNull(candidateProfiles.photoFileId)));
  const files = new Map((await getFiles(profiles.map((p) => p.photoFileId!))).map((f) => [f.id, f]));
  const viewer: FileViewer = { userId: ctx.user.id, isStaff: true, staffPermissions: ctx.permissions, memberships: [] };
  for (let i = 0; i < profiles.length; i += PHOTO_CONCURRENCY) {
    await Promise.all(
      profiles.slice(i, i + PHOTO_CONCURRENCY).map(async (p) => {
        const file = files.get(p.photoFileId!);
        const jpeg = file ? await photoJpeg(viewer, file) : null;
        if (file && jpeg) photos.set(p.id, { candidateId: p.id, userId: p.userId, fileId: file.id, jpeg });
      }),
    );
  }
  return photos;
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

const INK = rgb(0.039, 0.039, 0.043);
const MUTED = rgb(0.357, 0.38, 0.439);
const LINE = rgb(0.82, 0.835, 0.86);
const SOFT = rgb(0.945, 0.953, 0.961);
const ACCENT = rgb(0.055, 0.647, 0.914);
const WHITE = rgb(1, 1, 1);

const PAD = 10;
const BAND_H = 24;
const PHOTO = { width: 58, height: 68 };
const QR_SIZE = 72;

type Fonts = { regular: PDFFont; bold: PDFFont; clean: (text: string) => string };

/** True when the standard font draws every character (the sanitiser adds no "?" of its own). */
function drawable(f: Fonts, text: string): boolean {
  return f.clean(text).split("?").length === text.split("?").length;
}

/** Cut to `width` with "..." (already sanitised text). */
function truncate(text: string, font: PDFFont, size: number, width: number): string {
  if (font.widthOfTextAtSize(text, size) <= width) return text;
  let out = text;
  while (out.length > 1 && font.widthOfTextAtSize(`${out}...`, size) > width) out = out.slice(0, -1);
  return `${out.trimEnd()}...`;
}

/** Word wrap into at most `max` lines; the last line is truncated. */
function wrapLines(text: string, font: PDFFont, size: number, width: number, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  const words = text.split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i]!;
    if (font.widthOfTextAtSize(next, size) <= width || !line) {
      line = next;
      continue;
    }
    if (lines.length === max - 1) {
      line = `${line} ${words.slice(i).join(" ")}`;
      break;
    }
    lines.push(line);
    line = words[i]!;
  }
  if (line) lines.push(line);
  return lines.slice(0, max).map((l) => truncate(l, font, size, width));
}

/** The largest size from `max` down to `min` at which the text fits on one line, else `min`. */
function fitSize(text: string, font: PDFFont, max: number, width: number, min: number): number {
  let size = max;
  while (size > min && font.widthOfTextAtSize(text, size) > width) size -= 0.5;
  return size;
}

/** Text whose top is at `top`. */
function put(page: PDFPage, text: string, x: number, top: number, font: PDFFont, size: number, color: Color = INK): void {
  page.drawText(text, { x, y: top - size, size, font, color });
}

async function embedQr(doc: PDFDocument, url: string): Promise<PDFImage> {
  const png = await toBuffer(url, { margin: 1, width: 300, errorCorrectionLevel: "M", color: { dark: "#0a0a0bff", light: "#ffffffff" } });
  return doc.embedPng(png);
}

async function drawCard(doc: PDFDocument, page: PDFPage, f: Fonts, o: Point, card: BadgeCard, photo: Uint8Array | null, qrUrl: string): Promise<void> {
  const { width: W, height: H } = BADGE_CARD;
  page.drawRectangle({ x: o.x, y: o.y, width: W, height: H, color: WHITE, borderColor: LINE, borderWidth: 0.75 });

  // Band: brand on the left, kind and S.No on the right (white on near-black passes contrast; the accent is a stripe).
  page.drawRectangle({ x: o.x, y: o.y + H - BAND_H, width: W, height: BAND_H, color: INK });
  page.drawRectangle({ x: o.x, y: o.y + H - BAND_H - 2.5, width: W, height: 2.5, color: ACCENT });
  put(page, f.clean(BRAND.name.toUpperCase()), o.x + PAD, o.y + H - 8.5, f.bold, 7.5, WHITE);
  const right = f.clean(`${card.kind}  No. ${card.no}`);
  put(page, right, o.x + W - PAD - f.bold.widthOfTextAtSize(right, 7), o.y + H - 9, f.bold, 7, WHITE);

  // Photo, or initials on a soft box.
  const photoX = o.x + PAD;
  const photoY = o.y + H - BAND_H - 8 - PHOTO.height;
  const image = photo ? await doc.embedJpg(photo).catch(() => null) : null;
  if (image) page.drawImage(image, { x: photoX, y: photoY, ...PHOTO });
  else {
    page.drawRectangle({ x: photoX, y: photoY, ...PHOTO, color: SOFT, borderColor: LINE, borderWidth: 0.5 });
    if (card.initials) {
      const size = 22;
      const w = f.bold.widthOfTextAtSize(card.initials, size);
      // Baseline about half the cap height below the centre of the box.
      put(page, card.initials, photoX + (PHOTO.width - w) / 2, photoY + PHOTO.height / 2 + size * 0.64, f.bold, size, MUTED);
    }
  }

  // Name, trade and group to the right of the photo, above the QR code.
  const colX = photoX + PHOTO.width + PAD;
  const colW = o.x + W - PAD - colX;
  const floor = o.y + 18 + QR_SIZE + 4;
  let y = photoY + PHOTO.height;
  if (drawable(f, card.name)) {
    const name = f.clean(card.name);
    const size = fitSize(name, f.bold, 13, colW, 9);
    for (const line of wrapLines(name, f.bold, size, colW, 2)) {
      put(page, line, colX, y, f.bold, size);
      y -= size + 2.5;
    }
  } else {
    // The font cannot draw this script: a line to write the name by hand (no "?" marks, no transliteration).
    put(page, "Name (write by hand)", colX, y, f.regular, 6.5, MUTED);
    page.drawLine({ start: { x: colX, y: y - 22 }, end: { x: colX + colW, y: y - 22 }, thickness: 0.6, color: MUTED });
    y -= 27;
  }
  y -= 2;
  for (const line of wrapLines(f.clean(card.trade), f.regular, 9, colW, 2)) {
    if (y - 9 < floor) break;
    put(page, line, colX, y, f.regular, 9);
    y -= 11;
  }
  if (card.group) {
    const group = drawable(f, card.group) ? f.clean(card.group) : "Group booking";
    for (const line of wrapLines(group, f.regular, 7.5, colW, 2)) {
      if (y - 7.5 < floor) break;
      put(page, line, colX, y, f.regular, 7.5, MUTED);
      y -= 9.5;
    }
  }

  // Booking code (and token), title, date and time, place: bottom left, beside the QR code.
  const textW = W - 3 * PAD - QR_SIZE;
  let by = photoY - 6;
  const code = f.clean(card.token ? `${card.code}   Token ${card.token}` : card.code);
  put(page, truncate(code, f.bold, 11, textW), o.x + PAD, by, f.bold, 11);
  by -= 15;
  put(page, truncate(f.clean(card.title), f.regular, 7.5, textW), o.x + PAD, by, f.regular, 7.5);
  by -= 10.5;
  put(page, truncate(f.clean(card.when), f.bold, 7.5, textW), o.x + PAD, by, f.bold, 7.5);
  by -= 10.5;
  for (const line of wrapLines(f.clean(card.venue), f.regular, 7, textW, 2)) {
    put(page, line, o.x + PAD, by, f.regular, 7, MUTED);
    by -= 8.5;
  }
  put(page, "Never pay anyone for a job.", o.x + PAD, o.y + 12, f.bold, 6, MUTED);

  // QR: the signed staff check-in link (booking code only, no personal data).
  const qr = await embedQr(doc, qrUrl);
  const qrX = o.x + W - PAD - QR_SIZE;
  page.drawImage(qr, { x: qrX, y: o.y + 16, width: QR_SIZE, height: QR_SIZE });
  const caption = "Staff: scan to check in";
  put(page, caption, qrX + (QR_SIZE - f.regular.widthOfTextAtSize(caption, 5.5)) / 2, o.y + 12, f.regular, 5.5, MUTED);
}

function drawCropMarks(page: PDFPage, origin: Point): void {
  for (const mark of cropMarks(origin)) page.drawLine({ start: mark.from, end: mark.to, thickness: 0.5, color: MUTED });
}

/**
 * The PDF: A4 sheets of 8 cards (`single` false) with crop marks and a footer line, or the first card alone on A6.
 * `photos` by booking id; `qrUrl` gives each card's signed check-in link.
 */
export async function renderBadgesPdf(input: {
  title: string;
  cards: readonly BadgeCard[];
  photos: ReadonlyMap<string, Uint8Array>;
  qrUrl: (card: BadgeCard) => string;
  single: boolean;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const f: Fonts = { regular, bold: await doc.embedFont(StandardFonts.HelveticaBold), clean: makeWinAnsiSanitizer(regular) };
  doc.setTitle(input.title);
  doc.setAuthor(BRAND.name);
  doc.setCreator(BRAND.name);
  doc.setProducer(BRAND.name);

  if (input.single) {
    const card = input.cards[0];
    const page = doc.addPage([A6_PAGE.width, A6_PAGE.height]);
    if (card) {
      const origin = singleCardOrigin();
      await drawCard(doc, page, f, origin, card, input.photos.get(card.bookingId) ?? null, input.qrUrl(card));
      drawCropMarks(page, origin);
    }
    return doc.save();
  }

  const origins = sheetCardOrigins();
  const sheets = sheetsOf(input.cards);
  const footerTitle = f.clean(input.title);
  for (const [s, cards] of sheets.entries()) {
    const page = doc.addPage([A4_PAGE.width, A4_PAGE.height]);
    for (const [i, card] of cards.entries()) {
      await drawCard(doc, page, f, origins[i]!, card, input.photos.get(card.bookingId) ?? null, input.qrUrl(card));
      drawCropMarks(page, origins[i]!);
    }
    const footer = `${truncate(footerTitle, f.regular, 6.5, A4_PAGE.width - 160)}  -  sheet ${s + 1} of ${sheets.length}  -  cut along the marks`;
    put(page, footer, (A4_PAGE.width - f.regular.widthOfTextAtSize(footer, 6.5)) / 2, 12, f.regular, 6.5, MUTED);
  }
  if (!sheets.length) doc.addPage([A4_PAGE.width, A4_PAGE.height]);
  return doc.save();
}
