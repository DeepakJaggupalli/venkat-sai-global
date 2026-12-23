import { createHash, timingSafeEqual } from "node:crypto";

import { after } from "next/server";

import { logger } from "@/lib/logger";
import { featureOff } from "@/modules/settings/feature-gate";
import { handleTelegramUpdate } from "@/modules/telegram-alerts/bot";
import { loadBotCredentials } from "@/modules/telegram-alerts/credentials";
import { telegramUpdateSchema } from "@/modules/telegram-alerts/schemas";

/**
 * POST /api/v1/telegram/webhook — updates of the Telegram job alerts bot (set by connectBot with allowed_updates
 * message and callback_query). Authenticated by the x-telegram-bot-api-secret-token header (compared in constant
 * time), so no session and no CSRF check. Telegram retries anything that is not 2xx, so the update is answered 200 at
 * once and handled right after the response; unknown shapes are ignored.
 * Responses: 200 {} · 401 wrong secret (too large or unknown updates: 200 {}, ignored). While telegram_alerts.bot is
 * off or no bot is connected: 200 {}.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BODY_BYTES = 64 * 1024;
const HEADERS = { "Cache-Control": "no-store" };

/** Constant-time comparison that does not leak the secret's length (compares SHA-256 digests). */
function secretMatches(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b) && provided.length === expected.length;
}

export async function POST(request: Request): Promise<Response> {
  if (await featureOff("telegram_alerts.bot")) return Response.json({}, { headers: HEADERS });
  const credentials = await loadBotCredentials();
  if (!credentials) return Response.json({}, { headers: HEADERS });

  const provided = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!provided || !secretMatches(provided, credentials.secret)) return Response.json({ error: "Unauthorized." }, { status: 401, headers: HEADERS });

  // Too large for anything the bot reads: ignored with 200 (a 413 would make Telegram retry it and hold up the queue).
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) return Response.json({}, { headers: HEADERS });
  let raw: unknown;
  try {
    const text = await request.text();
    if (Buffer.byteLength(text, "utf8") > MAX_BODY_BYTES) return Response.json({}, { headers: HEADERS });
    raw = JSON.parse(text);
  } catch {
    return Response.json({}, { headers: HEADERS });
  }
  const parsed = telegramUpdateSchema.safeParse(raw);
  if (!parsed.success) return Response.json({}, { headers: HEADERS });

  after(async () => {
    try {
      await handleTelegramUpdate(parsed.data, credentials);
    } catch (error) {
      // Never the update itself: it may hold a worker's words.
      logger.warn("Telegram job alerts update could not be handled", { updateId: parsed.data.update_id, error: error instanceof Error ? error.name : "unknown" });
    }
  });
  return Response.json({}, { headers: HEADERS });
}
