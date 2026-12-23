import "server-only";

import type { Locale } from "@/i18n/config";
import type { ActionResult } from "@/lib/actions";

import { CV_PHOTO_MAX_BYTES } from "./schemas";

/** Largest accepted request: the photo plus the form fields (under the 4.5 MB Vercel body limit). */
export const CV_MAKER_BODY_LIMIT = CV_PHOTO_MAX_BYTES + 256 * 1024;

const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

export function cvNotFound(): Response {
  return new Response("Not found", { status: 404, headers: NO_STORE });
}

/** The made PDF as a download. Never cached; nothing about it is kept or logged. */
export function cvPdfResponse(bytes: Uint8Array, fileName: string): Response {
  return new Response(Buffer.from(bytes), {
    status: 200,
    headers: {
      ...NO_STORE,
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * Result for the enhanced form (`Accept: application/json`) as ActionResult JSON; plain posts without JavaScript are
 * sent back to the page (303) with `error=invalid|rate_limited` or `sent=<reference>` and the page language.
 */
export function cvFormResponse<T>(request: Request, status: number, result: ActionResult<T>, back: { path: string; locale: Locale; sent?: string | null }): Response {
  if ((request.headers.get("accept") ?? "").includes("application/json")) return Response.json(result, { status, headers: NO_STORE });
  const params = new URLSearchParams({ lang: back.locale });
  if (result.ok) params.set("sent", back.sent || "1");
  else params.set("error", result.code === "rate_limited" ? "rate_limited" : "invalid");
  // Relative Location (RFC 9110): stays on the host the browser used.
  return new Response(null, { status: 303, headers: { ...NO_STORE, Location: `${back.path}?${params.toString()}` } });
}

export function declaredTooLarge(request: Request): boolean {
  const declared = Number(request.headers.get("content-length"));
  return Number.isFinite(declared) && declared > CV_MAKER_BODY_LIMIT;
}
