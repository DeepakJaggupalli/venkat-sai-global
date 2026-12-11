import { redirect } from "next/navigation";

import { isUuid } from "@/app/admin/pipeline/_shared/server";
import { ActionError } from "@/lib/actions";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { salaryCheckWhatsappHref } from "@/modules/salary-checks/service";
import { featureOff } from "@/modules/settings/feature-gate";

const STATUS: Record<string, number> = { not_found: 404, forbidden: 403, invalid_state: 409 };

/**
 * GET /admin/checkins/salary/{id}/whatsapp: mark the month sent, reveal the worker's number (logged with a reason) and
 * open WhatsApp with the question and the private link. Needs candidates.manage and candidates.view_contact; not found
 * while switched off. A link from another site is refused (the request changes data).
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in again.", { status: 401 });
  if (await featureOff("ops.worker_checkins", "ops.salary_checks")) return new Response("Not found", { status: 404 });
  if (!staffCan(ctx, ["candidates.manage", "candidates.view_contact"])) return new Response("Forbidden", { status: 403 });
  if (request.headers.get("sec-fetch-site") === "cross-site") return new Response("Open this from the Command Centre.", { status: 403 });
  const { id } = await params;
  if (!isUuid(id)) return new Response("Not found", { status: 404 });
  let href: string;
  try {
    href = await salaryCheckWhatsappHref(ctx, id);
  } catch (error) {
    if (error instanceof ActionError) return new Response(error.message, { status: STATUS[error.code ?? ""] ?? 403, headers: { "content-type": "text/plain; charset=utf-8" } });
    throw error;
  }
  redirect(href);
}
