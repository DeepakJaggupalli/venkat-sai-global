import type { NextRequest } from "next/server";

import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { exportFilename, xlsxResponse } from "@/lib/xlsx-export";
import { audit, logDataAccess } from "@/modules/audit";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { featureOff } from "@/modules/settings/feature-gate";
import { attendanceMonthWorkbook } from "@/modules/staff-attendance/export";
import { ATTENDANCE_FEATURE, ATTENDANCE_SHEET_FEATURE, TEAM_PERMISSION } from "@/modules/staff-attendance/labels";
import { attendanceContext, monthSheet } from "@/modules/staff-attendance/queries";
import { monthOf } from "@/modules/staff-attendance/rules";
import { monthParamSchema } from "@/modules/staff-attendance/schemas";

/**
 * GET /admin/attendance/sheet?month=YYYY-MM — Excel month sheet of staff attendance and leave (default: this month).
 * Managers only (tasks.team), two-factor rule as the pages, both switches, rate limited with the other staff
 * downloads, never cached, recorded in the audit trail and the data-access log (it names staff members).
 */
export async function GET(request: NextRequest): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in as staff to download this sheet.", { status: 401 });
  if (!staffCan(ctx, TEAM_PERMISSION)) return new Response("Only managers with the team view can download the attendance sheet.", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  if (await featureOff(ATTENDANCE_FEATURE, ATTENDANCE_SHEET_FEATURE)) return new Response("Not found.", { status: 404 });
  const limit = await rateLimit(`admin:xlsx-export:${ctx.user.id}`, 30, 3600);
  if (!limit.allowed) return new Response("Too many downloads. Try again later.", { status: 429 });

  const now = new Date();
  const thisMonth = monthOf((await attendanceContext(now)).today);
  const asked = monthParamSchema.parse(request.nextUrl.searchParams.get("month") ?? undefined);
  const month = asked && asked <= thisMonth ? asked : thisMonth;
  try {
    const sheet = await monthSheet(ctx, month, now);
    const bytes = await attendanceMonthWorkbook({ month, zone: sheet.zone, rows: sheet.rows });
    const metadata = { list: "staff_attendance", month, rowCount: sheet.rows.length, staffCount: sheet.staffCount, format: "xlsx" };
    await logDataAccess({ actorUserId: ctx.user.id, subjectType: "export", subjectId: "staff_attendance", dataCategory: "business", accessType: "export", reason: "Excel download: staff attendance and leave", metadata });
    await audit({ action: "export.downloaded", entityType: "export", entityId: null, actorUserId: ctx.user.id, metadata });
    // xlsxResponse sends Cache-Control: private, no-store.
    return xlsxResponse(bytes, exportFilename(`staff-attendance-${month}`, now));
  } catch (error) {
    logger.error("Staff attendance sheet failed", { error });
    return new Response("The sheet could not be made. Please try again.", { status: 500 });
  }
}
