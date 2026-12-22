import { logger } from "@/lib/logger";
import { getRequestMeta, isSameOrigin } from "@/lib/request";
import { NO_STORE_HEADERS } from "@/modules/analytics/http";
import { closeVisitorChat } from "@/modules/live-chat/service";
import { chatTokenHash, readChatToken } from "@/modules/live-chat/token";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * POST /api/v1/chat/close: the visitor ends their waiting or open chat (kept for staff until the purge).
 *   204 closed (or nothing to close) · 403 cross-site · 404 switched off
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return Response.json({ error: "cross_site" }, { status: 403, headers: NO_STORE_HEADERS });
  if (await featureOff("site.live_chat")) return Response.json({ error: "off" }, { status: 404, headers: NO_STORE_HEADERS });
  const token = await readChatToken();
  if (!token) return new Response(null, { status: 204, headers: NO_STORE_HEADERS });
  try {
    const { ipHash } = await getRequestMeta();
    await closeVisitorChat({ tokenHash: chatTokenHash(token), ipHash });
    return new Response(null, { status: 204, headers: NO_STORE_HEADERS });
  } catch (error) {
    logger.error("Website chat: closing the chat failed", { error });
    return Response.json({ error: "generic" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
