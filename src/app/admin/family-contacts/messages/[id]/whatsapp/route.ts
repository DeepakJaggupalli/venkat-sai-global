import { redirect } from "next/navigation";

import { isUuid } from "@/app/admin/pipeline/_shared/server";
import { ActionError } from "@/lib/actions";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { sendFamilyMessage } from "@/modules/family-contacts/service";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /admin/family-contacts/messages/{id}/whatsapp — mark the family message as sent and open WhatsApp with the text
 * (in the family's language) and a fresh private link. A GET that changes a status, like the check-in links: requests
 * started from another site are refused.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in again.", { status: 401 });
  if (!staffCan(ctx, "candidates.manage")) return new Response("Forbidden", { status: 403 });
  if (request.headers.get("sec-fetch-site") === "cross-site") return new Response("Forbidden", { status: 403 });
  const { id } = await params;
  if (!isUuid(id)) return new Response("Not found", { status: 404 });
  if (await featureOff("ops.worker_checkins", "ops.family_contacts")) return new Response("Not found", { status: 404 });
  let href: string;
  try {
    href = await sendFamilyMessage(ctx, id);
  } catch (error) {
    if (error instanceof ActionError) return new Response(error.message, { status: error.code === "not_found" ? 404 : 409, headers: { "content-type": "text/plain; charset=utf-8" } });
    throw error;
  }
  redirect(href);
}
