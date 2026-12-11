import type { NextRequest } from "next/server";

import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { reportParamsSchema } from "@/modules/owner-report/periods";
import { OWNER_REPORT_PERMISSION } from "@/modules/owner-report/schemas";
import { ownerReportPdf } from "@/modules/owner-report/service";
import { featureOff } from "@/modules/settings/feature-gate";
import { pdfResponse } from "@/server/pdf/pack";

/**
 * GET /admin/reports/weekly/pdf?period=week|month&start=YYYY-MM-DD — the report as a PDF, with the same figures the
 * viewer sees on the page (counts and per-currency sums only, no personal data). Staff session, dashboard.view, the
 * staff 2FA rule, the switch, 30 an hour; audited with the period and section keys.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in as staff to download the report.", { status: 401 });
  if (!staffCan(ctx, OWNER_REPORT_PERMISSION)) return new Response("You do not have permission to open the weekly report.", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  if (await featureOff("reports.owner_weekly")) return new Response("The weekly report is switched off in Settings, Modules.", { status: 404 });
  const parsed = reportParamsSchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return new Response("Choose a week or a month.", { status: 400 });
  const limit = await rateLimit(`admin:owner-report-pdf:${ctx.user.id}`, 30, 3600);
  if (!limit.allowed) return new Response("Too many downloads. Try again later.", { status: 429 });
  try {
    const { bytes, filename } = await ownerReportPdf(ctx, parsed.data);
    const response = pdfResponse(bytes, filename);
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  } catch (error) {
    if (error instanceof ActionError) return new Response(error.message, { status: error.code === "forbidden" ? 403 : 400 });
    logger.error("Weekly report PDF failed", { error });
    return new Response("The PDF could not be created. Please try again.", { status: 500 });
  }
}
