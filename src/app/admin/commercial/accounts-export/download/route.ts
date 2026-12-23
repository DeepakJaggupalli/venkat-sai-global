import type { NextRequest } from "next/server";

import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { exportFilename, xlsxResponse } from "@/lib/xlsx-export";
import { availableParts, chooseSheets, ACCOUNTS_EXPORT_FEATURE, ACCOUNTS_EXPORT_PERMISSION, ACCOUNTS_TALLY_FEATURE, OFFICE_BOOK_PERMISSION, resolvePeriod } from "@/modules/accounts-export/rules";
import { accountsDownloadSchema } from "@/modules/accounts-export/schemas";
import { buildAccountsExport } from "@/modules/accounts-export/service";
import { csvFilename, csvResponse } from "@/modules/exports/csv";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { platformZone } from "@/modules/requirement-costs/access";
import { enabledFeatures, featureOff } from "@/modules/settings/feature-gate";
import { todayInZone } from "@/modules/training/rules";

/**
 * GET /admin/commercial/accounts-export/download?month=YYYY-MM | from=YYYY-MM-DD&to=YYYY-MM-DD &sheets=...&format=xlsx|csv
 * The accountant's file for one month or a range of at most 12 months: Excel (a sheet per part and the totals per
 * currency) or the Tally-friendly CSV. commercial.reports (office expense rows also commercial.office_expenses), the
 * two-factor rule, every switch per part, rate limited with the other staff downloads, never cached or stored, recorded
 * as `accounts.exported` in the audit trail.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in as staff to download this file.", { status: 401 });
  if (!staffCan(ctx, ACCOUNTS_EXPORT_PERMISSION)) return new Response("You do not have permission to download the accounts.", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  if (await featureOff(ACCOUNTS_EXPORT_FEATURE)) return new Response("Not found.", { status: 404 });

  const search = request.nextUrl.searchParams;
  const parsed = accountsDownloadSchema.safeParse({
    period: { month: search.get("month") ?? undefined, from: search.get("from") ?? undefined, to: search.get("to") ?? undefined },
    sheets: search.getAll("sheets"),
    format: search.get("format") ?? undefined,
  });
  if (!parsed.success) return new Response(parsed.error.issues[0]?.message ?? "Check the period and the sheets.", { status: 400 });
  const { format } = parsed.data;
  if (format === "csv" && (await featureOff(ACCOUNTS_TALLY_FEATURE))) return new Response("Not found.", { status: 404 });

  const parts = availableParts(await enabledFeatures(), staffCan(ctx, OFFICE_BOOK_PERMISSION));
  const sheets = chooseSheets(parsed.data.sheets, parts);
  if (!sheets.length) return new Response("Nothing to download: every part of this file is switched off or not open to you.", { status: 404 });

  const limit = await rateLimit(`admin:xlsx-export:${ctx.user.id}`, 30, 3600);
  if (!limit.allowed) return new Response("Too many downloads. Try again later.", { status: 429 });

  const period = resolvePeriod(parsed.data.period, todayInZone(platformZone()));
  try {
    const generatedAt = new Date();
    const { bytes } = await buildAccountsExport(ctx, { period, sheets, parts, format });
    const slug = `accounts-${period.month ?? `${period.from}-to-${period.to}`}`;
    return format === "csv" ? csvResponse(bytes, csvFilename(`${slug}-tally`, generatedAt)) : xlsxResponse(bytes, exportFilename(slug, generatedAt));
  } catch (error) {
    logger.error("Accounts export failed", { error });
    return new Response("The file could not be made. Please try again.", { status: 500 });
  }
}
