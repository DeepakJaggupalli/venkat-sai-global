import { isUuid } from "@/app/admin/pipeline/_shared/server";
import { ActionError } from "@/lib/actions";
import { rateLimit } from "@/lib/rate-limit";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { STAFF_TWO_FACTOR_MESSAGE, staffTwoFactorMissing } from "@/modules/identity/staff-route";
import { featureOff } from "@/modules/settings/feature-gate";
import { OPEN_BURST, OPEN_PERMISSIONS } from "@/modules/whatsapp-batches/rules";
import { openRecipientChat } from "@/modules/whatsapp-batches/service";

const TEXT = { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } as const;

function text(message: string, status: number): Response {
  return new Response(message, { status, headers: TEXT });
}

const ERROR_STATUS: Record<string, number> = { not_found: 404, forbidden: 403, invalid_state: 409, conflict: 409, rate_limited: 429 };

/**
 * GET /admin/whatsapp/{batchId}/open/{recipientId}: reveals the person's current number (logged as a data access),
 * fills in the message and answers 303 to WhatsApp click-to-chat. It records the first opening, so requests started
 * from another site are refused. Links to it are plain <a> tags (never prefetched).
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string; recipientId: string }> }): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return text("Sign in again.", 401);
  if (await featureOff("ops.whatsapp_batches")) return text("Not found", 404);
  if (!staffCan(ctx, [...OPEN_PERMISSIONS])) return text("Opening chats needs permission to see contact details.", 403);
  if (await staffTwoFactorMissing(ctx)) return text(STAFF_TWO_FACTOR_MESSAGE, 403);
  if (request.headers.get("sec-fetch-site") === "cross-site") return text("Forbidden", 403);
  const { id, recipientId } = await params;
  if (!isUuid(id) || !isUuid(recipientId)) return text("Not found", 404);
  const burst = await rateLimit(`whatsapp-open:user:${ctx.user.id}`, OPEN_BURST.limit, OPEN_BURST.windowSeconds);
  if (!burst.allowed) return text("Too many chats opened in a few minutes. Wait a little and try again.", 429);

  let href: string;
  try {
    href = await openRecipientChat(ctx, id.toLowerCase(), recipientId.toLowerCase());
  } catch (error) {
    if (error instanceof ActionError) return text(error.message, ERROR_STATUS[error.code ?? ""] ?? 409);
    throw error;
  }
  return new Response(null, { status: 303, headers: { location: href, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}
