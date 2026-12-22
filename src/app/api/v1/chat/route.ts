import { ActionError } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { getRequestMeta, isSameOrigin } from "@/lib/request";
import { NO_STORE_HEADERS, readBodyWithLimit } from "@/modules/analytics/http";
import { getVisitorChatState } from "@/modules/live-chat/queries";
import { LIVE_CHAT_LIMITS } from "@/modules/live-chat/rules";
import { chatPollSchema, chatPostSchema } from "@/modules/live-chat/schemas";
import { markVisitorSeen, sendVisitorMessage, startVisitorChat } from "@/modules/live-chat/service";
import { chatTokenHash, ensureChatToken, readChatToken } from "@/modules/live-chat/token";
import type { ChatApiErrorCode } from "@/modules/live-chat/types";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * Website chat (site.live_chat), visitor side. People answer from /admin/chat; nothing here replies on its own.
 *
 * GET  /api/v1/chat?after=<ISO time> -> { availability, chat: { code, status, closedReason, messages[] } | null, cursor }
 *      (only the messages after the cursor; the visitor is the vsg_chat cookie)
 * POST /api/v1/chat  { action: "start", message, name?, phone?, consent?, locale, pagePath? } | { action: "send", message }
 *      -> 200 { ok: true, code? } · 400 invalid (+ field) · 403 cross-site · 404 switched off · 409 closed / ended
 *      · 413 too large · 429 rate limited
 * Never cached. No analytics events; message text is never logged.
 */
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8 * 1024;

function fail(code: ChatApiErrorCode, status: number, field?: string): Response {
  return Response.json(field ? { error: code, field } : { error: code }, { status, headers: NO_STORE_HEADERS });
}

function notFound(): Response {
  return fail("off", 404);
}

function fromActionError(error: ActionError): Response {
  switch (error.code) {
    case "rate_limited":
      return fail("rate_limited", 429);
    case "closed":
      return fail("closed", 409);
    case "ended":
      return fail("ended", 409);
    case "feature_off":
      return notFound();
    default:
      return fail("generic", 400);
  }
}

export async function GET(request: Request): Promise<Response> {
  if (await featureOff("site.live_chat")) return notFound();
  const url = new URL(request.url);
  const parsed = chatPollSchema.safeParse({ after: url.searchParams.get("after") ?? undefined });
  const after = parsed.success && parsed.data.after ? new Date(parsed.data.after) : null;
  try {
    const { ipHash } = await getRequestMeta();
    if (ipHash) {
      const rl = await rateLimit(`live-chat:poll:${ipHash}`, LIVE_CHAT_LIMITS.pollsPerIpPerMinute, 60);
      if (!rl.allowed) return fail("rate_limited", 429);
    }
    const token = await readChatToken();
    const tokenHash = token ? chatTokenHash(token) : null;
    const state = await getVisitorChatState(tokenHash, after);
    if (tokenHash && state.chat && state.chat.status !== "closed") await markVisitorSeen(tokenHash);
    return Response.json(state, { headers: NO_STORE_HEADERS });
  } catch (error) {
    logger.error("Website chat: reading the chat failed", { error });
    return fail("generic", 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return fail("cross_site", 403);
  if (await featureOff("site.live_chat")) return notFound();

  const body = await readBodyWithLimit(request, MAX_BODY_BYTES);
  if (!body.ok) return fail("invalid", body.status);
  let json: unknown;
  try {
    json = JSON.parse(body.text);
  } catch {
    return fail("invalid", 400);
  }
  const parsed = chatPostSchema.safeParse(json);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return fail("invalid", 400, typeof field === "string" ? field : undefined);
  }

  try {
    const { ipHash } = await getRequestMeta();
    if (parsed.data.action === "start") {
      const token = await ensureChatToken();
      const result = await startVisitorChat(parsed.data, { tokenHash: chatTokenHash(token), ipHash });
      return Response.json({ ok: true, code: result.code }, { headers: NO_STORE_HEADERS });
    }
    const token = await readChatToken();
    if (!token) return fail("ended", 409);
    await sendVisitorMessage(parsed.data.message, { tokenHash: chatTokenHash(token), ipHash });
    return Response.json({ ok: true }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof ActionError) return fromActionError(error);
    logger.error("Website chat: saving a message failed", { error });
    return fail("generic", 500);
  }
}
