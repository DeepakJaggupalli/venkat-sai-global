import { logger } from "@/lib/logger";
import { getRequestMeta } from "@/lib/request";
import { SHORTLIST_FEATURE } from "@/modules/employer-shortlists/constants";
import { employerPack } from "@/modules/employer-shortlists/public";
import { featureOff } from "@/modules/settings/feature-gate";
import { pdfResponse } from "@/server/pdf/pack";

/**
 * GET /shortlist/<token>/pack/<number>: one candidate's PDF for the employer (profile sheet, or the CV pack for a trusted
 * employer), watermarked with the employer's name. 404 for a bad token or number, 410 once the link expired, was stopped
 * or the requirement closed. Every download is recorded (event + data-access log).
 */
export const maxDuration = 60;

const text = (body: string, status: number) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });

export async function GET(_request: Request, { params }: { params: Promise<{ token: string; number: string }> }): Promise<Response> {
  if (await featureOff(SHORTLIST_FEATURE)) return text("Not found.", 404);
  const { token, number } = await params;
  if (!/^[1-9]\d{0,2}$/.test(number)) return text("Not found.", 404);
  try {
    const result = await employerPack(token, Number(number), { ipHash: (await getRequestMeta()).ipHash });
    if (result.kind === "not_found") return text("Not found.", 404);
    if (result.kind === "gone") return text("This shortlist link no longer works. Please message Venkat Sai Global for a new link.", 410);
    if (result.kind === "rate_limited") return text("Too many downloads. Please try again later.", 429);
    const response = pdfResponse(result.pack.bytes, result.pack.filename);
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  } catch (error) {
    logger.error("Employer shortlist PDF failed", { error });
    return text("The PDF could not be created. Please try again.", 500);
  }
}
