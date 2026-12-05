import { redirect } from "next/navigation";

import { isUuid } from "@/app/admin/pipeline/_shared/server";
import { ActionError } from "@/lib/actions";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { returnWhatsappHref } from "@/modules/returning-workers/service";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /admin/returning-workers/{id}/whatsapp: reveal the worker's number (logged with a reason) and open WhatsApp
 * with the welcome-back text. Needs candidates.manage and candidates.view_contact; not found while switched off.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in again.", { status: 401 });
  if (await featureOff("ops.returning_workers")) return new Response("Not found", { status: 404 });
  if (!staffCan(ctx, ["candidates.manage", "candidates.view_contact"])) return new Response("Forbidden", { status: 403 });
  const { id } = await params;
  if (!isUuid(id)) return new Response("Not found", { status: 404 });
  let href: string;
  try {
    href = await returnWhatsappHref(ctx, id);
  } catch (error) {
    if (error instanceof ActionError) return new Response(error.message, { status: error.code === "not_found" ? 404 : 403, headers: { "content-type": "text/plain; charset=utf-8" } });
    throw error;
  }
  redirect(href);
}
