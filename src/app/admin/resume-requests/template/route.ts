import type { NextRequest } from "next/server";

import { logger } from "@/lib/logger";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { renderBlankResumeTemplate } from "@/modules/resume-service/service";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /admin/resume-requests/template?format=docx|pdf — the business's resume layout with every value empty (no
 * personal data), generated from code. candidates.manage.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in as staff to download the template.", { status: 401 });
  if (await featureOff("services.resume_writing")) return new Response("Not found", { status: 404 });
  if (!staffCan(ctx, "candidates.manage")) return new Response("You do not have permission to download the template.", { status: 403 });
  if (await staffTwoFactorMissing(ctx)) return new Response(STAFF_TWO_FACTOR_MESSAGE, { status: 403 });
  const format = request.nextUrl.searchParams.get("format") === "pdf" ? "pdf" : "docx";
  try {
    const bytes = await renderBlankResumeTemplate(ctx, format);
    return new Response(bytes as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="venkat-sai-resume-template.${format}"`,
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    logger.error("Blank resume template failed", { error });
    return new Response("The template could not be created. Please try again.", { status: 500 });
  }
}
