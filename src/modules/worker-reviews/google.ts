import "server-only";

import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { toBuffer } from "qrcode";

import { BRAND } from "@/config/site";
import { getSetting } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";

import { cleanGoogleReviewUrl } from "./google-link";

/** The saved Google review link ("" when none or not a Google link). */
export async function getGoogleReviewUrl(): Promise<string> {
  return cleanGoogleReviewUrl(String((await getSetting("reviews.google_review_url").catch(() => "")) ?? ""));
}

/** The link to show in review prompts: null while prompts are switched off (Modules) or no link is saved. */
export async function googleReviewPromptUrl(): Promise<string | null> {
  if (!(await featureOn("site.google_review_prompts"))) return null;
  return (await getGoogleReviewUrl()) || null;
}

const INK = rgb(0.04, 0.04, 0.05);
const GREY = rgb(0.35, 0.37, 0.4);
const TEAL = rgb(0.05, 0.45, 0.47);

/** A4 poster for the office: "Share your experience on Google" with a big QR code of the review link. */
export async function renderGoogleReviewPoster(link: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${BRAND.name} - Google review QR`);
  const page = doc.addPage([595.28, 841.89]);
  const W = page.getWidth();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const centre = (text: string, y: number, size: number, font = regular, color = INK) => page.drawText(text, { x: (W - font.widthOfTextAtSize(text, size)) / 2, y, size, font, color });

  centre(BRAND.name.toUpperCase(), 760, 16, bold, TEAL);
  centre("Share your experience", 690, 40, bold);
  centre("on Google", 642, 40, bold);
  centre("Scan with your phone camera. It takes one minute", 596, 15, regular, GREY);
  centre("and helps other workers choose a trustworthy agency.", 576, 15, regular, GREY);

  const qr = await doc.embedPng(await toBuffer(link, { margin: 1, width: 640, errorCorrectionLevel: "M", color: { dark: "#0a0a0bff", light: "#ffffffff" } }));
  const size = 330;
  page.drawImage(qr, { x: (W - size) / 2, y: 210, width: size, height: size });

  centre("Every honest review helps, good or bad. Thank you!", 168, 15, bold);
  if (link.length <= 70) centre(link, 140, 10, regular, GREY);
  return doc.save();
}
