import type { NextRequest } from "next/server";

import { logger } from "@/lib/logger";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { QR_CAMPAIGNS_FEATURE, QR_CAMPAIGNS_VIEW } from "@/modules/qr-campaigns/labels";
import { campaignQrPng, campaignQrSvg } from "@/modules/qr-campaigns/qr";
import { getCampaign } from "@/modules/qr-campaigns/queries";
import { isCampaignId, qrFormatSchema } from "@/modules/qr-campaigns/schemas";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /admin/campaigns/<id>/qr?format=png|svg — downloads the campaign's QR code (content.view, ops.qr_campaigns).
 * The code holds the short link with ?s=qr. Made on request, nothing stored; never cached.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in as staff to download this QR code.", { status: 401 });
  if (!staffCan(ctx, QR_CAMPAIGNS_VIEW)) return new Response("You do not have permission to download this QR code.", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  if (await featureOff(QR_CAMPAIGNS_FEATURE)) return new Response("Not found.", { status: 404 });

  const { id } = await params;
  if (!isCampaignId(id)) return new Response("Not found.", { status: 404 });
  const format = qrFormatSchema.parse(request.nextUrl.searchParams.get("format") ?? undefined);
  try {
    const campaign = await getCampaign(ctx, id);
    if (!campaign) return new Response("Not found.", { status: 404 });
    const filename = `qr-${campaign.code}.${format}`;
    const headers = { "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
    if (format === "svg") return new Response(await campaignQrSvg(campaign.code), { headers: { ...headers, "Content-Type": "image/svg+xml; charset=utf-8" } });
    return new Response(new Uint8Array(await campaignQrPng(campaign.code)), { headers: { ...headers, "Content-Type": "image/png" } });
  } catch (error) {
    logger.error("QR campaign code could not be made", { error });
    return new Response("The QR code could not be made. Try again.", { status: 500 });
  }
}
