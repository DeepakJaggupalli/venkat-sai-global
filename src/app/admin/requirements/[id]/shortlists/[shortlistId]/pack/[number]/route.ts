import type { NextRequest } from "next/server";

import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { DETAIL_LEVEL_VALUES, MANAGE_PERMISSIONS, RATE_LIMITS, SHORTLIST_FEATURE } from "@/modules/employer-shortlists/constants";
import { staffShortlistPack } from "@/modules/employer-shortlists/service";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { featureOff } from "@/modules/settings/feature-gate";
import { pdfResponse } from "@/server/pdf/pack";

/**
 * GET /admin/requirements/[id]/shortlists/[shortlistId]/pack/[number]?level=initials|full — the employer's PDF of one
 * person, for staff to check (requirements.view + recruitment.manage; full only while the employer is trusted). Includes
 * people whose agreement is not confirmed yet. Every download is logged by the service.
 */
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; shortlistId: string; number: string }> }): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in as staff to download this PDF.", { status: 401 });
  if (!staffCan(ctx, [...MANAGE_PERMISSIONS])) return new Response("You do not have permission to download shortlist PDFs.", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  if (await featureOff(SHORTLIST_FEATURE)) return new Response("Not found.", { status: 404 });
  const { id, shortlistId, number } = await params;
  if (!UUID.test(id) || !UUID.test(shortlistId) || !/^[1-9]\d{0,2}$/.test(number)) return new Response("Not found.", { status: 404 });
  const [limit, windowSeconds] = RATE_LIMITS.staffPdf;
  if (!(await rateLimit(`admin:shortlist-pack:${ctx.user.id}`, limit, windowSeconds)).allowed) return new Response("Too many downloads. Try again later.", { status: 429 });
  const requested = request.nextUrl.searchParams.get("level");
  const level = DETAIL_LEVEL_VALUES.find((l) => l === requested);
  try {
    const pack = await staffShortlistPack(ctx, { requirementId: id, shortlistId, number: Number(number), level });
    if (!pack) return new Response("This person is not on the shortlist.", { status: 404 });
    return pdfResponse(pack.bytes, pack.filename);
  } catch (error) {
    if (error instanceof ActionError) return new Response(error.message, { status: error.code === "forbidden" ? 403 : 400 });
    logger.error("Staff shortlist PDF failed", { error });
    return new Response("The PDF could not be created. Please try again.", { status: 500 });
  }
}
