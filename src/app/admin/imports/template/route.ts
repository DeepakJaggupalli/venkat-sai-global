import type { NextRequest } from "next/server";

import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { exportFilename, xlsxResponse } from "@/lib/xlsx-export";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { IMPORT_KIND_FEATURE, IMPORT_KIND_PERMISSION } from "@/modules/imports/fields";
import { importTemplateQuerySchema } from "@/modules/imports/schemas";
import { importTemplate } from "@/modules/imports/service";
import { featureOff } from "@/modules/settings/feature-gate";

/** GET /admin/imports/template?kind=leads|requirements — the blank import workbook of one kind. No personal data. */
export async function GET(request: NextRequest): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in as staff to download the template.", { status: 401 });
  const parsed = importTemplateQuerySchema.safeParse({ kind: request.nextUrl.searchParams.get("kind") ?? undefined });
  if (!parsed.success) return new Response("Choose which template to download.", { status: 400 });
  const { kind } = parsed.data;
  if (await featureOff("admin.import_centre", IMPORT_KIND_FEATURE[kind])) return new Response("Not found", { status: 404 });
  if (!staffCan(ctx, IMPORT_KIND_PERMISSION[kind])) return new Response("You do not have permission to import this kind of file.", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  try {
    return xlsxResponse(await importTemplate(ctx, kind), exportFilename(`${kind}-import-template`));
  } catch (error) {
    if (error instanceof ActionError) return new Response(error.message, { status: 400 });
    logger.error("Import centre template failed", { errorName: error instanceof Error ? error.name : typeof error });
    return new Response("The template could not be made. Please try again.", { status: 500 });
  }
}
