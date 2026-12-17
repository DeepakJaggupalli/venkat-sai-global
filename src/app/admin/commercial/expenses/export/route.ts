import type { NextRequest } from "next/server";

import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { exportFilename, xlsxResponse } from "@/lib/xlsx-export";
import { audit, logDataAccess } from "@/modules/audit";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { officeExpensesWorkbook } from "@/modules/office-expenses/export";
import { getMonthlySums, listExpensesForExport, OFFICE_EXPENSES_EXPORT_LIMIT } from "@/modules/office-expenses/queries";
import { MONTH_PICKER_LIMIT, monthOf, monthRange, monthsBetween, OFFICE_EXPENSES_EXPORT_FEATURE, OFFICE_EXPENSES_FEATURE, OFFICE_EXPENSES_PERMISSION } from "@/modules/office-expenses/rules";
import { officeExpenseExportSchema } from "@/modules/office-expenses/schemas";
import { monthlyTotals } from "@/modules/office-expenses/totals";
import { platformZone } from "@/modules/requirement-costs/access";
import { featureOff } from "@/modules/settings/feature-gate";
import { todayInZone } from "@/modules/training/rules";

/**
 * GET /admin/commercial/expenses/export?from=YYYY-MM-DD&to=YYYY-MM-DD — Excel file of the office expense book: the
 * entries of the range and the monthly totals per currency of its months (default: this month). Owner only
 * (commercial.office_expenses), two-factor rule as the pages, both switches, rate limited with the other staff
 * downloads, never cached, recorded in the audit trail and the data-access log ("paid to" can name a person).
 */
export async function GET(request: NextRequest): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in as staff to download this list.", { status: 401 });
  if (!staffCan(ctx, OFFICE_EXPENSES_PERMISSION)) return new Response("You do not have permission to download office expenses.", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  if (await featureOff(OFFICE_EXPENSES_FEATURE, OFFICE_EXPENSES_EXPORT_FEATURE)) return new Response("Not found.", { status: 404 });
  const limit = await rateLimit(`admin:xlsx-export:${ctx.user.id}`, 30, 3600);
  if (!limit.allowed) return new Response("Too many downloads. Try again later.", { status: 429 });

  const params = officeExpenseExportSchema.parse(Object.fromEntries(request.nextUrl.searchParams.entries()));
  const thisMonth = monthRange(monthOf(todayInZone(platformZone())));
  const from = params.from ?? (params.to ? monthRange(monthOf(params.to)).from : thisMonth.from);
  const to = params.to ?? (params.from ? monthRange(monthOf(params.from)).to : thisMonth.to);
  try {
    const [entries, sums] = await Promise.all([listExpensesForExport(ctx, from, to), getMonthlySums(ctx, monthOf(to))]);
    const months = monthsBetween(monthOf(from), monthOf(to), MONTH_PICKER_LIMIT).reverse();
    const generatedAt = new Date();
    const bytes = await officeExpensesWorkbook({ entries: entries.items, totalEntries: entries.total, from, to, monthly: monthlyTotals(sums, months), maxRows: OFFICE_EXPENSES_EXPORT_LIMIT });
    const rowCount = entries.items.length;
    const metadata = { list: "office_expenses", from, to, rowCount, total: entries.total, truncated: entries.total > rowCount, format: "xlsx" };
    await logDataAccess({ actorUserId: ctx.user.id, subjectType: "export", subjectId: "office_expenses", dataCategory: "business", accessType: "export", reason: "Excel download: office expenses", metadata });
    await audit({ action: "export.downloaded", entityType: "export", entityId: null, actorUserId: ctx.user.id, metadata });
    return xlsxResponse(bytes, exportFilename("office-expenses", generatedAt));
  } catch (error) {
    logger.error("Office expenses export failed", { error });
    return new Response("The list could not be exported. Please try again.", { status: 500 });
  }
}
