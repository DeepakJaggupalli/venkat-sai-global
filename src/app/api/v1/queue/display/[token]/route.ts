import { createHash } from "node:crypto";

import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { getRequestMeta } from "@/lib/request";
import { getDisplayView } from "@/modules/walkin-queue/queries";

export const dynamic = "force-dynamic";

/** The screen polls every 5 seconds (12 a minute); a few screens may share one link. */
const LINK_LIMIT = 30;
const NETWORK_LIMIT = 120;
const WINDOW_SECONDS = 60;

const PRIVATE_HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" };

function notFound(): Response {
  return Response.json({ error: "not_found" }, { status: 404, headers: PRIVATE_HEADERS });
}

/**
 * GET /api/v1/queue/display/<signed display link>: the waiting-room screen's numbers (now serving, next, closed). No
 * session: the signed link is the proof, and the route only reads. Every refusal (switch off, forged, ended or
 * replaced link) is the same 404. Rate-limited per link and per network; the token is never logged (the bucket key is
 * its hash).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  try {
    const token = (await params).token;
    const meta = await getRequestMeta();
    const linkKey = createHash("sha256").update(token).digest("base64url").slice(0, 32);
    for (const [key, limit] of [
      [`queue-display-ip:${meta.ipHash ?? "unknown"}`, NETWORK_LIMIT],
      [`queue-display:${linkKey}`, LINK_LIMIT],
    ] as const) {
      const result = await rateLimit(key, limit, WINDOW_SECONDS);
      if (!result.allowed) return Response.json({ error: "rate_limited" }, { status: 429, headers: { ...PRIVATE_HEADERS, "Retry-After": String(WINDOW_SECONDS) } });
    }
    const view = await getDisplayView(token);
    if (!view) return notFound();
    return Response.json(view, { headers: PRIVATE_HEADERS });
  } catch (error) {
    logger.error("Queue display failed", { error });
    return Response.json({ error: "unavailable" }, { status: 500, headers: PRIVATE_HEADERS });
  }
}
