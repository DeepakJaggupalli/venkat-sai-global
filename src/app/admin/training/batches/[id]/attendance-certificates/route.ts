import type { NextRequest } from "next/server";

import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { featureOff } from "@/modules/settings/feature-gate";
import { renderBatchAttendanceCertificates } from "@/modules/training/attendance-certificates";
import { pdfResponse } from "@/server/pdf/pack";

import { isUuid } from "../../../../pipeline/_shared/server";

/** GET /admin/training/batches/[id]/attendance-certificates — the batch's approved certificates of attendance in one PDF (training.certificates). */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in as staff to download certificates.", { status: 401 });
  if (!staffCan(ctx, "training.certificates")) return new Response("You do not have permission to do this.", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  if (await featureOff("admin.training", "training.batch_attendance", "documents.enabled")) return new Response("Not found", { status: 404 });
  const { id } = await params;
  if (!isUuid(id)) return new Response("Not found", { status: 404 });
  const limit = await rateLimit(`admin:attendance-certificates:${ctx.user.id}`, 20, 3600);
  if (!limit.allowed) return new Response("Too many downloads. Try again later.", { status: 429 });
  try {
    const result = await renderBatchAttendanceCertificates(ctx, id);
    if (!result) return new Response("No approved certificate of attendance in this batch yet.", { status: 404 });
    const response = pdfResponse(result.bytes, `${result.code}-certificates-of-attendance.pdf`);
    response.headers.set("X-Robots-Tag", "noindex");
    return response;
  } catch (error) {
    if (error instanceof ActionError) return new Response(error.message, { status: error.code === "forbidden" ? 403 : error.code === "not_found" ? 404 : 400 });
    logger.error("Certificates of attendance print failed", { error });
    return new Response("The certificates could not be printed. Please try again.", { status: 500 });
  }
}
