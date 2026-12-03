import "server-only";

import type { Metadata } from "next";

import { getSettings } from "@/modules/settings";

import { cleanVerificationCode } from "./verification-code";

export type VerificationCodes = { google: string; bing: string; googleFromServer: boolean; bingFromServer: boolean };

/** Codes saved on /admin/seo first; the GOOGLE_SITE_VERIFICATION and BING_SITE_VERIFICATION server settings as fallback. */
export async function verificationCodes(): Promise<VerificationCodes> {
  const saved = await getSettings(["seo.google_verification", "seo.bing_verification"]).catch(() => null);
  const google = cleanVerificationCode(saved?.["seo.google_verification"]);
  const bing = cleanVerificationCode(saved?.["seo.bing_verification"]);
  const envGoogle = cleanVerificationCode(process.env.GOOGLE_SITE_VERIFICATION);
  const envBing = cleanVerificationCode(process.env.BING_SITE_VERIFICATION);
  return { google: google || envGoogle, bing: bing || envBing, googleFromServer: !google && Boolean(envGoogle), bingFromServer: !bing && Boolean(envBing) };
}

/** The ownership tags for the homepage (the only page Google and Bing check). */
export async function siteVerificationMetadata(): Promise<Pick<Metadata, "verification">> {
  const { google, bing } = await verificationCodes();
  if (!google && !bing) return {};
  return { verification: { ...(google ? { google } : {}), ...(bing ? { other: { "msvalidate.01": bing } } : {}) } };
}
