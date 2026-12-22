import { NextResponse, type NextRequest } from "next/server";

import { SETTINGS } from "@/config/settings";
import { logger } from "@/lib/logger";
import { getRequestMeta } from "@/lib/request";
import { campaignCookie } from "@/modules/qr-campaigns/cookie";
import { QR_CAMPAIGNS_LINKS_FEATURE, QR_CAMPAIGNS_RESULTS_FEATURE } from "@/modules/qr-campaigns/labels";
import { campaignCookieDays, campaignLandingPath, recordCampaignVisit, resolveCampaignLink, type CampaignLink } from "@/modules/qr-campaigns/service";
import { featureOff, featureOn } from "@/modules/settings/feature-gate";

/**
 * GET /q/<code> — the short link of a QR campaign (a village poster, a newspaper ad, an ITI visit...). `?s=qr` is
 * added inside the printed QR code, so visits are split into QR and typed or shared link.
 *
 * - ops.qr_campaigns_links off: 404 (as /r/<code>).
 * - Unknown code: the homepage, nothing counted.
 * - Paused or ended campaign: its page, nothing counted, no cookie.
 * - Active campaign: one visit added to the day's count (a number only, at most once per visitor per hour, link
 *   previews not counted), the vsg_cmp cookie remembers the code while ops.qr_campaigns_results is on, and the
 *   visitor lands on the campaign's page with UTM tags (the homepage when that page is switched off).
 *
 * A database error is logged and the visitor is still redirected. Never cached (it may carry a cookie); relative
 * Location, as /go/ and /r/.
 */
const NO_STORE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } as const;

function redirectTo(path: string): NextResponse {
  return new NextResponse(null, { status: 307, headers: { Location: path, ...NO_STORE } });
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }): Promise<Response> {
  if (await featureOff(QR_CAMPAIGNS_LINKS_FEATURE)) return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  const { code } = await params;
  const channel = request.nextUrl.searchParams.get("s") === "qr" ? "qr" : "link";

  let link: CampaignLink | null = null;
  try {
    link = await resolveCampaignLink(code);
  } catch (error) {
    // A database hiccup must never stop the visitor from reaching the website.
    logger.warn("QR campaign link could not be checked", { error });
  }
  if (!link) return redirectTo("/");

  let landing = "/";
  try {
    landing = await campaignLandingPath(link, channel);
  } catch (error) {
    logger.warn("QR campaign landing page could not be checked", { error });
  }
  const response = redirectTo(landing);
  if (link.status !== "active") return response;

  try {
    if (await featureOn(QR_CAMPAIGNS_RESULTS_FEATURE)) {
      const days = await campaignCookieDays().catch(() => SETTINGS["qr_campaigns.cookie_days"].default);
      const cookie = campaignCookie(link.code, { days, production: process.env.NODE_ENV === "production" });
      if (cookie) response.cookies.set(cookie.name, cookie.value, cookie.options);
    }
  } catch (error) {
    logger.warn("QR campaign cookie could not be set", { error });
  }
  try {
    const meta = await getRequestMeta();
    await recordCampaignVisit(link, channel, { ipHash: meta.ipHash, userAgent: meta.userAgent });
  } catch (error) {
    logger.warn("QR campaign visit could not be counted", { error });
  }
  return response;
}
