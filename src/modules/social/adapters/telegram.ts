import "server-only";

import { logger } from "@/lib/logger";

import { prepareSocialImage, SocialImageError } from "../images";
import type { SocialAdapter, SocialSendJob, SocialSendResult, SocialVerifyResult, TelegramCredentials } from "../types";

/**
 * Telegram channel posting (Bot API). The owner's bot posts the picture with the caption and apply link in the
 * owner's channel (sendPhoto), or a text post with a link preview when the item has no picture (sendMessage).
 * The bot token sits in the request path: never log the URL, a request or an error object that may carry it.
 */

const API_BASE = "https://api.telegram.org";
const TIMEOUT_MS = 20_000;
/** Telegram's limits: photo captions 1024 characters, text messages 4096. */
const CAPTION_MAX = 1024;
const TEXT_MAX = 4096;
const ERROR_MAX = 300;

const BAD_TOKEN = "The bot token is wrong or was revoked. Create a new token with @BotFather and connect again.";
const CANNOT_POST = "The bot cannot post in this channel. Add the bot to the channel as an admin who can post.";
const NOT_ADMIN = "Add the bot to the channel as an admin who can post";
const NO_ANSWER = "Telegram did not answer in time. Try again in a few minutes.";

type TelegramResponse<T> = { ok: boolean; result?: T; description?: string; error_code?: number; parameters?: { retry_after?: number } };
type ApiFailure = { kind: "api"; status: number; description: string; retryAfter?: number } | { kind: "network" };
type CallOutcome<T> = { kind: "ok"; result: T } | ApiFailure;

/** "@name" for public channels (also accepts "name" and t.me links), or the numeric chat id (-100...). */
function chatId(channel: string): string {
  const value = channel.trim();
  if (/^-?\d+$/.test(value)) return value;
  const name = value.replace(/^https?:\/\/(www\.)?t\.me\//i, "").replace(/^@/, "").replace(/\/.*$/, "");
  return `@${name}`;
}

/** Telegram's own description without anything that could be the token, kept short. */
function cleanDescription(description: string | undefined, token: string): string {
  const text = (description ?? "").split(token).join("[token]").replace(/\s+/g, " ").trim();
  return text.length > ERROR_MAX ? `${text.slice(0, ERROR_MAX - 1)}…` : text;
}

async function call<T>(token: string, method: string, body: Record<string, unknown>): Promise<CallOutcome<T>> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    // Timeout or network failure; the error object may contain the URL (and so the token): never log it.
    logger.warn("telegram: request failed", { method });
    return { kind: "network" };
  }
  let data: TelegramResponse<T> | null = null;
  try {
    data = (await res.json()) as TelegramResponse<T>;
  } catch {
    data = null;
  }
  if (res.ok && data?.ok && data.result !== undefined) return { kind: "ok", result: data.result };
  return {
    kind: "api",
    status: data?.error_code ?? res.status,
    description: cleanDescription(data?.description, token),
    retryAfter: data?.parameters?.retry_after,
  };
}

function isChatNotFound(description: string): boolean {
  return /chat not found/i.test(description);
}

function sendError(failure: ApiFailure, preparedImageFileId: string | null): SocialSendResult {
  if (failure.kind === "network") return { ok: false, error: NO_ANSWER, retryable: true, preparedImageFileId };
  const { status, description } = failure;
  if (status === 429) {
    return { ok: false, error: "Telegram asked us to slow down. The post will be tried again.", retryable: true, retryAfterSeconds: failure.retryAfter, preparedImageFileId };
  }
  if (status === 401) return { ok: false, error: BAD_TOKEN, retryable: false, accountProblem: true, preparedImageFileId };
  if (status === 403 || (status === 400 && isChatNotFound(description))) return { ok: false, error: CANNOT_POST, retryable: false, accountProblem: true, preparedImageFileId };
  if (status >= 500) return { ok: false, error: "Telegram had a problem on its side. The post will be tried again.", retryable: true, preparedImageFileId };
  return { ok: false, error: description ? `Telegram refused the post: ${description}` : `Telegram refused the post (error ${status}).`, retryable: false, preparedImageFileId };
}

/**
 * The 4:5 picture to post. prepareSocialImage reuses the copy made on an earlier try, and first checks that the source
 * is still public: a picture made private or deleted since is never posted.
 */
async function pictureFor(job: SocialSendJob): Promise<{ fileId: string; url: string } | null> {
  if (!job.sourceImageFileId) return null;
  return prepareSocialImage(job.sourceImageFileId, "feed");
}

/** The caption with the link on its own line when the caption does not already carry it (and it still fits). */
function withLink(text: string, url: string | null, max: number): string {
  if (!url || text.includes(url)) return text.slice(0, max);
  const joined = text ? `${text}\n\n${url}` : url;
  return joined.length <= max ? joined : text.slice(0, max);
}

function postUrl(chat: string, messageId: number): string | null {
  return chat.startsWith("@") ? `https://t.me/${chat.slice(1)}/${messageId}` : null;
}

async function verify(credentials: TelegramCredentials | null): Promise<SocialVerifyResult> {
  if (!credentials?.botToken || !credentials.channel) return { ok: false, error: "Telegram is not connected. Save the bot token and the channel name first." };
  const token = credentials.botToken.trim();
  const chat = chatId(credentials.channel);

  const me = await call<{ id: number; username?: string }>(token, "getMe", {});
  if (me.kind === "network") return { ok: false, error: NO_ANSWER };
  if (me.kind === "api") return { ok: false, error: me.status === 401 || me.status === 404 ? BAD_TOKEN : `Telegram refused the bot token: ${me.description || `error ${me.status}`}` };

  const info = await call<{ title?: string; username?: string }>(token, "getChat", { chat_id: chat });
  if (info.kind === "network") return { ok: false, error: NO_ANSWER };
  if (info.kind === "api") {
    if (info.status === 403 || isChatNotFound(info.description)) return { ok: false, error: `${NOT_ADMIN}. Channel ${chat} was not found or the bot is not in it.` };
    return { ok: false, error: `Telegram could not open the channel: ${info.description || `error ${info.status}`}` };
  }

  const member = await call<{ status?: string; can_post_messages?: boolean }>(token, "getChatMember", { chat_id: chat, user_id: me.result.id });
  if (member.kind === "network") return { ok: false, error: NO_ANSWER };
  if (member.kind === "api" || member.result.status !== "administrator" || !member.result.can_post_messages) return { ok: false, error: NOT_ADMIN };

  return { ok: true, name: info.result.title?.trim() || chat };
}

async function send(job: SocialSendJob, credentials: TelegramCredentials | null): Promise<SocialSendResult> {
  if (!credentials?.botToken || !credentials.channel) return { ok: false, error: "Telegram is not connected.", retryable: false, accountProblem: true };
  if (job.action !== "post") return { ok: false, error: "Telegram only takes posts.", retryable: false };
  const token = credentials.botToken.trim();
  const chat = chatId(credentials.channel);
  const caption = (job.caption ?? job.title).trim();

  let picture: { fileId: string; url: string } | null = null;
  try {
    picture = await pictureFor(job);
  } catch (error) {
    // The picture is still being checked: try again later rather than posting without it.
    if (error instanceof SocialImageError && error.retryable) return { ok: false, error: error.message, retryable: true, preparedImageFileId: job.preparedImageFileId };
    // Any other picture problem never stops the post: it goes out as text with the link preview.
    logger.warn("telegram: picture could not be prepared, posting text", { postId: job.postId });
  }
  const preparedImageFileId = picture?.fileId ?? job.preparedImageFileId;

  const outcome = picture
    ? await call<{ message_id: number }>(token, "sendPhoto", { chat_id: chat, photo: picture.url, caption: withLink(caption, job.url, CAPTION_MAX) })
    : await call<{ message_id: number }>(token, "sendMessage", {
        chat_id: chat,
        text: withLink(caption, job.url, TEXT_MAX),
        ...(job.url ? { link_preview_options: { url: job.url } } : {}),
      });

  if (outcome.kind !== "ok") return sendError(outcome, preparedImageFileId);
  const messageId = outcome.result.message_id;
  return { ok: true, externalId: String(messageId), externalUrl: postUrl(chat, messageId), preparedImageFileId };
}

export const telegramAdapter: SocialAdapter = {
  channel: "telegram",
  verify: (credentials) => verify(credentials.telegram),
  send: (job, credentials) => send(job, credentials.telegram),
};
