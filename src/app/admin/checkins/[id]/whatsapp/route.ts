import { redirect } from "next/navigation";

import { isUuid } from "@/app/admin/pipeline/_shared/server";
import { markCheckinSent } from "@/modules/checkins/service";
import { getStaffContext, staffCan } from "@/modules/identity/authz";

/** GET /admin/checkins/{id}/whatsapp — mark the check-in as sent and open WhatsApp with the message and link. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in again.", { status: 401 });
  if (!staffCan(ctx, "candidates.manage")) return new Response("Forbidden", { status: 403 });
  const { id } = await params;
  if (!isUuid(id)) return new Response("Not found", { status: 404 });
  redirect(await markCheckinSent(ctx, id));
}
