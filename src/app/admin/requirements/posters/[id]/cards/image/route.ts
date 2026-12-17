import { logger } from "@/lib/logger";
import { requireStaff } from "@/modules/identity/authz";
import { renderJobCard } from "@/modules/job-cards/render";
import { jobCardImageQuerySchema, jobCardPosterIdSchema } from "@/modules/job-cards/schemas";
import { getJobCardData } from "@/modules/job-cards/service";
import { featureOff } from "@/modules/settings/feature-gate";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * GET /admin/requirements/posters/<id>/cards/image?size=square|story&qr=<site>&download=1 — the job card of a live
 * requirement poster as a PNG. Made on request and never stored. Read-only, so no CSRF check; content.view as the
 * share kit.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const ctx = await requireStaff("content.view");
  if (await featureOff("social.job_cards")) return new Response("Not found", { status: 404, headers: NO_STORE });
  const id = jobCardPosterIdSchema.safeParse((await params).id);
  const sp = new URL(request.url).searchParams;
  const query = jobCardImageQuerySchema.safeParse({ size: sp.get("size"), qr: sp.get("qr") ?? undefined, download: sp.get("download") ?? undefined });
  if (!id.success) return new Response("Not found", { status: 404, headers: NO_STORE });
  if (!query.success) return new Response("Choose a size: square or story.", { status: 400, headers: NO_STORE });
  if (query.data.size === "story" && (await featureOff("social.job_cards_story"))) return new Response("Not found", { status: 404, headers: NO_STORE });

  const data = await getJobCardData(ctx, id.data, { qr: query.data.qr });
  if (!data) return new Response("Not found", { status: 404, headers: NO_STORE });
  try {
    return await renderJobCard(data, query.data.size, { download: query.data.download === "1" });
  } catch (error) {
    logger.warn("Job card could not be made", { error, size: query.data.size });
    return new Response("The job card could not be made right now. Please try again in a few minutes.", { status: 503, headers: NO_STORE });
  }
}
