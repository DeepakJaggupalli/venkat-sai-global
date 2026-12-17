import { NextResponse, type NextRequest } from "next/server";

import { SETTINGS } from "@/config/settings";
import { logger } from "@/lib/logger";
import { getRequestMeta } from "@/lib/request";
import { featureOff } from "@/modules/settings/feature-gate";
import { viaCookie } from "@/modules/share-kit/cookie";
import { recordShareKitVisit, resolveShareKitLink, SHARE_KIT_LANDING_FALLBACK, shareKitLandingPath, shareKitLinkDays } from "@/modules/share-kit/service";

/**
 * GET /go/<site>/<poster slug> — a share kit tracking link pasted on a job site or in WhatsApp. A site that is on and
 * a live requirement poster: one visit is added to the day's count for that poster and site (a number only, at most
 * once per visitor per hour, link previews not counted), the `vsg_via` cookie remembers the site key for the CV form
 * (share_kit.link_days days) and the visitor lands on the requirement page with UTM tags. Anything else lands on
 * /requirements without counting. Never cached (it may carry a cookie); relative Location, as /r/<code>.
 */
const NO_STORE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } as const;

function redirectTo(path: string): NextResponse {
  return new NextResponse(null, { status: 307, headers: { Location: path, ...NO_STORE } });
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ site: string; slug: string }> }): Promise<Response> {
  if (await featureOff("social.share_kit_links")) return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  const { site, slug } = await params;
  let link: Awaited<ReturnType<typeof resolveShareKitLink>> = null;
  try {
    link = await resolveShareKitLink(site, slug);
  } catch (error) {
    // A database hiccup must never stop the visitor from reaching the jobs.
    logger.warn("Share kit link could not be checked", { error });
  }
  if (!link) return redirectTo(SHARE_KIT_LANDING_FALLBACK);

  const response = redirectTo(shareKitLandingPath(link.siteKey, link.slug));
  // The cookie does not depend on the count: a failed count still lets a CV from this site be attributed.
  let days: number | null = null;
  try {
    days = await shareKitLinkDays();
  } catch (error) {
    logger.warn("Share kit link days could not be read", { error });
  }
  const cookie = viaCookie(link.siteKey, { days: days ?? SETTINGS["share_kit.link_days"].default, production: process.env.NODE_ENV === "production" });
  if (cookie) response.cookies.set(cookie.name, cookie.value, cookie.options);
  try {
    const meta = await getRequestMeta();
    await recordShareKitVisit(link, { ipHash: meta.ipHash, userAgent: meta.userAgent });
  } catch (error) {
    logger.warn("Share kit visit could not be counted", { error });
  }
  return response;
}
