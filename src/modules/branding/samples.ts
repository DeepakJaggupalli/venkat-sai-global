import "server-only";

import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont } from "pdf-lib";

import { BRAND } from "@/config/site";
import { absoluteUrl } from "@/lib/env";
import { buildEmail, type BuiltEmail, type EmailLook } from "@/modules/notifications/email-layout";
import { drawLetterhead, drawLetterheadFooter, type LetterheadInput } from "@/server/pdf/letterhead";

/**
 * Samples for the branding page (/admin/settings/branding): a notification email built with the real layout and a
 * one-page letter on the letterhead. Both say they are samples; neither holds personal data or a reference number.
 */

export const SAMPLE_LETTER_TITLE = "SAMPLE - not a real letter";

/** A notification email with sample words, in the look emails are sent with now (null = the previous layout). */
export function sampleEmail(look: EmailLook | null): BuiltEmail {
  return buildEmail({
    locale: "en",
    subject: "Sample notification",
    preheader: "This is how notification emails look.",
    bodyHtml:
      "<p style=\"margin:0 0 16px 0;\">Hello Recipient name,</p><p style=\"margin:0 0 16px 0;\">This is a sample. Real emails carry the words of their own template, in the person's language.</p>",
    bodyText: "Hello Recipient name,\n\nThis is a sample. Real emails carry the words of their own template, in the person's language.",
    cta: { label: "Open your account", url: absoluteUrl("/") },
    brand: { name: BRAND.name, legalEntity: BRAND.legalEntity, address: BRAND.headquarters, homeUrl: absoluteUrl("/") },
    footer: {
      reason: `You are receiving this email because you have a ${BRAND.name} account.`,
      preferencesUrl: absoluteUrl("/account/notifications/preferences"),
      unsubscribeUrl: absoluteUrl("/notifications/unsubscribe?token=preview"),
      unsubscribeLabel: "Unsubscribe from these emails",
    },
    look,
  });
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const SAMPLE_PARAGRAPHS = [
  "This page shows the letterhead as it is set now on the Letterhead and emails page of the Command Centre.",
  "While their switches are on, certificates and letters, test and training day packs, employer shortlist PDFs, the owner report and attendance sheets use this letterhead. Each document keeps its own reference number, verification code and wording.",
  "This sample has no reference number and no signature. Do not send it to anyone.",
];

/** One A4 page on the letterhead, marked as a sample in the title and across the page. */
export async function renderSampleLetter(letterhead: LetterheadInput, printedOn: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${SAMPLE_LETTER_TITLE} - ${BRAND.name} letterhead`);
  doc.setAuthor(BRAND.name);
  doc.setCreator(BRAND.name);
  const fonts = { regular: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
  const W = 595.28;
  const H = 841.89;
  const X = 64;
  const width = W - 2 * X;
  const page = doc.addPage([W, H]);
  const ink = rgb(0.04, 0.04, 0.045);

  const mark = "SAMPLE";
  const markSize = 110;
  const a = (30 * Math.PI) / 180;
  const markW = fonts.bold.widthOfTextAtSize(mark, markSize);
  page.drawText(mark, { x: W / 2 - (markW / 2) * Math.cos(a), y: H / 2 - (markW / 2) * Math.sin(a), size: markSize, font: fonts.bold, color: rgb(0.85, 0.85, 0.87), rotate: degrees(30), opacity: 0.6 });

  let y = drawLetterhead(page, fonts, letterhead, { x: X, top: H - 40, width, orientation: "portrait", aside: `Printed ${printedOn}` });
  drawLetterheadFooter(page, fonts, letterhead, { x: X, width, orientation: "portrait" });
  page.drawText(SAMPLE_LETTER_TITLE, { x: X, y: y - 12, size: 16, font: fonts.bold, color: ink });
  y -= 46;
  for (const paragraph of SAMPLE_PARAGRAPHS) {
    for (const line of wrap(paragraph, fonts.regular, 11.5, width)) {
      page.drawText(line, { x: X, y, size: 11.5, font: fonts.regular, color: ink });
      y -= 17;
    }
    y -= 8;
  }
  return doc.save();
}
