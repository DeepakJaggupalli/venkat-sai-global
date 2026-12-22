import "server-only";

import { toBuffer, toString } from "qrcode";

import { absoluteUrl } from "@/lib/env";

import { campaignQrPath, campaignShortPath } from "./labels";

/**
 * QR codes of campaigns (the qrcode package, as job cards and badges): the code holds the full short link with
 * `?s=qr`, so scans are counted as QR visits. Nothing is stored; every picture is made on request.
 */

export type CampaignQrFormat = "svg" | "png";

/** The short link to type, print or share (counted as "link"). */
export function campaignLinkUrl(code: string): string {
  return absoluteUrl(campaignShortPath(code));
}

/** The link inside the QR code (counted as "qr"). */
export function campaignQrUrl(code: string): string {
  return absoluteUrl(campaignQrPath(code));
}

export async function campaignQrSvg(code: string): Promise<string> {
  return toString(campaignQrUrl(code), { type: "svg", margin: 2, errorCorrectionLevel: "M" });
}

export async function campaignQrPng(code: string, width = 1200): Promise<Buffer> {
  return toBuffer(campaignQrUrl(code), { type: "png", margin: 2, width, errorCorrectionLevel: "M" });
}

/** The SVG as a data URL for an <img> (preview and printed poster). */
export async function campaignQrDataUrl(code: string): Promise<string> {
  return `data:image/svg+xml;base64,${Buffer.from(await campaignQrSvg(code)).toString("base64")}`;
}
