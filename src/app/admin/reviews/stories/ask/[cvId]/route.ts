import { redirect } from "next/navigation";

import { ActionError } from "@/lib/actions";
import { isUuid } from "@/modules/files/keys";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { featureOff } from "@/modules/settings/feature-gate";
import { storyWhatsappHref } from "@/modules/worker-stories/service";

const STATUS: Record<string, number> = { not_found: 404, forbidden: 403, invalid_state: 409 };

/**
 * GET /admin/reviews/stories/ask/{cvId}?kind=ask|confirm: reveal the worker's number (logged with a reason), record
 * the ask and open WhatsApp with the message and the story page of the worker's check-in link, in their language.
 * "ask" asks a departed worker for a story; "confirm" asks them to check a suggested wording. Needs candidates.manage
 * and candidates.view_contact; not found while either switch is off. A link from another site is refused (the request
 * records data).
 */
export async function GET(request: Request, { params }: { params: Promise<{ cvId: string }> }): Promise<Response> {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Sign in again.", { status: 401 });
  if (await featureOff("site.worker_stories", "ops.worker_checkins")) return new Response("Not found", { status: 404 });
  if (!staffCan(ctx, ["candidates.manage", "candidates.view_contact"])) return new Response("Forbidden", { status: 403 });
  if (request.headers.get("sec-fetch-site") === "cross-site") return new Response("Open this from the Command Centre.", { status: 403 });
  const { cvId } = await params;
  if (!isUuid(cvId)) return new Response("Not found", { status: 404 });
  const kind = new URL(request.url).searchParams.get("kind") === "confirm" ? "confirm" : "ask";
  let href: string;
  try {
    href = await storyWhatsappHref(ctx, cvId, kind);
  } catch (error) {
    if (error instanceof ActionError) return new Response(error.message, { status: STATUS[error.code ?? ""] ?? 403, headers: { "content-type": "text/plain; charset=utf-8" } });
    throw error;
  }
  redirect(href);
}
