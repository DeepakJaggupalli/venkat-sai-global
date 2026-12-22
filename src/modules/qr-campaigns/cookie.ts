/**
 * The vsg_cmp cookie (client-safe, pure): which QR campaign the visitor came from, set by /q/<code> and read when a
 * CV, booking or call-back is sent so it counts for the campaign. It holds a campaign code only (never an id of the
 * visitor), lasts qr_campaigns.cookie_days days, httpOnly and SameSite=Lax (it must survive the tap from a camera
 * app), Secure in production. Same shape as share-kit's vsg_via.
 */
import { QR_CAMPAIGN_CODE_RE } from "@/db/schema/qr-campaigns";

export const CAMPAIGN_COOKIE = "vsg_cmp";
export const CAMPAIGN_COOKIE_MAX_DAYS = 90;

export type CampaignCookie = {
  name: typeof CAMPAIGN_COOKIE;
  value: string;
  options: { httpOnly: true; sameSite: "lax"; secure: boolean; path: "/"; maxAge: number };
};

/** The cookie for a campaign code, or null for a value that cannot be a code. `days` is clamped to 1..90. */
export function campaignCookie(code: string, opts: { days: number; production: boolean }): CampaignCookie | null {
  if (!QR_CAMPAIGN_CODE_RE.test(code)) return null;
  const days = Math.min(CAMPAIGN_COOKIE_MAX_DAYS, Math.max(1, Math.trunc(opts.days) || 1));
  return { name: CAMPAIGN_COOKIE, value: code, options: { httpOnly: true, sameSite: "lax", secure: opts.production, path: "/", maxAge: days * 24 * 60 * 60 } };
}

/** The campaign code from the cookie value, or null when missing or not a valid code. */
export function readCampaignCookie(value: string | null | undefined): string | null {
  return typeof value === "string" && QR_CAMPAIGN_CODE_RE.test(value) ? value : null;
}
