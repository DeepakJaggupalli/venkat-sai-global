import type { NextRequest } from "next/server";

import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { featureOff } from "@/modules/settings/feature-gate";
import { buildAttendanceSheet } from "@/modules/training/attendance-sheet";
import { attendanceSheetQuerySchema } from "@/modules/training/batch-days-schemas";
import { pdfResponse } from "@/server/pdf/pack";

import { isUuid } from "../../../../pipeline/_shared/server";

/**
 * GET /admin/training/batches/[id]/attendance-sheet?from=&to=&blank=1 — the printable attendance sheet (names only)
 * for staff with training.view or training.manage. Whole batch without a range (62 days at most).
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in as staff to download the attendance sheet.", { status: 401 });
  if (!staffCan(ctx, ["training.view", "training.manage"], "any")) return new Response("You do not have permission to do this.", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  if (await featureOff("admin.training", "training.batch_attendance")) return new Response("Not found", { status: 404 });
  const { id } = await params;
  if (!isUuid(id)) return new Response("Not found", { status: 404 });
  const search = request.nextUrl.searchParams;
  const query = attendanceSheetQuerySchema.safeParse({ from: search.get("from") || undefined, to: search.get("to") || undefined, blank: search.get("blank") ?? undefined });
  if (!query.success) return new Response(query.error.issues[0]?.message ?? "Check the dates and try again.", { status: 400 });
  const limit = await rateLimit(`admin:attendance-sheet:${ctx.user.id}`, 60, 3600);
  if (!limit.allowed) return new Response("Too many downloads. Try again later.", { status: 429 });
  try {
    const { bytes, filename } = await buildAttendanceSheet(ctx, id, query.data);
    const response = pdfResponse(bytes, filename);
    response.headers.set("X-Robots-Tag", "noindex");
    return response;
  } catch (error) {
    if (error instanceof ActionError) return new Response(error.message, { status: error.code === "forbidden" ? 403 : error.code === "not_found" ? 404 : 400 });
    logger.error("Attendance sheet failed", { error });
    return new Response("The attendance sheet could not be created. Please try again.", { status: 500 });
  }
}
