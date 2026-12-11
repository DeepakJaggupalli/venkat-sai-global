import { createHash } from "node:crypto";

import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { getRequestMeta } from "@/lib/request";
import { getTicketView } from "@/modules/walkin-queue/queries";

export const dynamic = "force-dynamic";

/** The ticket page polls every 10 seconds (6 a minute); a few tabs of one phone fit. */
const LINK_LIMIT = 20;
/** Per network: a waiting room shares one wifi. */
const NETWORK_LIMIT = 300;
const WINDOW_SECONDS = 60;

const PRIVATE_HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" };

/**
 * GET /api/v1/queue/ticket/<signed ticket link>: one person's token (number, status, counter, people ahead, closed).
 * Only the ticket model: never the first name or booking code (the page shows those once, server-side). Every refusal
 * is the same 404; the token is never logged.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  try {
    const token = (await params).token;
    const meta = await getRequestMeta();
    const linkKey = createHash("sha256").update(token).digest("base64url").slice(0, 32);
    for (const [key, limit] of [
      [`queue-ticket-ip:${meta.ipHash ?? "unknown"}`, NETWORK_LIMIT],
      [`queue-ticket:${linkKey}`, LINK_LIMIT],
    ] as const) {
      const result = await rateLimit(key, limit, WINDOW_SECONDS);
      if (!result.allowed) return Response.json({ error: "rate_limited" }, { status: 429, headers: { ...PRIVATE_HEADERS, "Retry-After": String(WINDOW_SECONDS) } });
    }
    const view = await getTicketView(token);
    if (!view) return Response.json({ error: "not_found" }, { status: 404, headers: PRIVATE_HEADERS });
    return Response.json(view.ticket, { headers: PRIVATE_HEADERS });
  } catch (error) {
    logger.error("Queue ticket failed", { error });
    return Response.json({ error: "unavailable" }, { status: 500, headers: PRIVATE_HEADERS });
  }
}
