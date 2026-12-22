import "server-only";

import { cookies } from "next/headers";

import { hmacToken, randomToken } from "@/lib/crypto";

import { LIVE_CHAT_API_PATH, LIVE_CHAT_COOKIE, LIVE_CHAT_COOKIE_DAYS, LIVE_CHAT_TOKEN_RE } from "./rules";

/**
 * The visitor's chat token: 32 random bytes (base64url) in the vsg_chat cookie (HttpOnly, SameSite=Lax, Secure in
 * production, 30 days). The cookie is sent to the chat API only (its path), never to other pages. The database keeps
 * only its HMAC, so a leaked table row cannot be used to read or write a chat.
 */

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: LIVE_CHAT_API_PATH,
  maxAge: LIVE_CHAT_COOKIE_DAYS * 24 * 60 * 60,
};

export function chatTokenHash(token: string): string {
  return hmacToken(token, "live-chat");
}

/** The token in the request cookie, or null when absent or malformed. Route Handlers only. */
export async function readChatToken(): Promise<string | null> {
  const value = (await cookies()).get(LIVE_CHAT_COOKIE)?.value;
  return value && LIVE_CHAT_TOKEN_RE.test(value) ? value : null;
}

/** The token in the cookie, or a new one set on the response (30 days from now either way). Route Handlers only. */
export async function ensureChatToken(): Promise<string> {
  const jar = await cookies();
  const existing = jar.get(LIVE_CHAT_COOKIE)?.value;
  const token = existing && LIVE_CHAT_TOKEN_RE.test(existing) ? existing : randomToken(32);
  jar.set(LIVE_CHAT_COOKIE, token, { ...COOKIE_OPTIONS, secure: process.env.NODE_ENV === "production" });
  return token;
}
