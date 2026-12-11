import { NextResponse, type NextRequest } from "next/server";

import { logger } from "@/lib/logger";
import { resolveReferralLanding } from "@/modules/referrals/service";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /r/<CODE> — a referrer's share link. A valid, active code sets the `vsg_ref` cookie (30 days, httpOnly,
 * SameSite=Lax, Secure in production); /send-cv reads it and stores the code on the CV. Every visitor then lands on
 * the homepage, which shows the open requirements first. Unknown or blocked codes redirect without a cookie.
 * The response is never cached (it may carry a cookie), and the Location is relative so it stays on the host used.
 * The landing URL carries fixed UTM tags so Analytics, Sources shows referral traffic; never the code (it names a
 * person).
 */

const REFERRAL_LANDING = "/?utm_source=refer_a_friend&utm_medium=whatsapp";
export async function GET(_request: NextRequest, { params }: { params: Promise<{ code: string }> }): Promise<Response> {
  if (await featureOff("site.referrals")) return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  const { code } = await params;
  const response = new NextResponse(null, { status: 307, headers: { Location: REFERRAL_LANDING, "Cache-Control": "private, no-store" } });
  try {
    const cookie = await resolveReferralLanding(code, { production: process.env.NODE_ENV === "production" });
    if (cookie) response.cookies.set(cookie.name, cookie.value, cookie.options);
  } catch (error) {
    // A database hiccup must never stop the visitor from reaching the jobs.
    logger.warn("Referral link could not be checked", { error });
  }
  return response;
}
