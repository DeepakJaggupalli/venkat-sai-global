import type { NextRequest } from "next/server";

import { logger } from "@/lib/logger";
import { buildFileHeaders, notModified } from "@/modules/files/http";
import { isUuid } from "@/modules/files/keys";
import { openFileContent } from "@/modules/files/service";
import { publicStoryPhoto } from "@/modules/worker-stories/queries";

/**
 * GET /stories/photo/<story id>?variant=thumb|md — the photo of a worker story, ONLY while the story is on the
 * website with "show my photo" ticked (checked on every request: `no-cache` with an ETag, so a withdrawal or "photo
 * off" takes effect at once). Story photos are private files: they are never served through /media (cached for a
 * year) or linked directly. Inline image only, not indexed.
 */
const NOT_FOUND_HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, noimageindex" };

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  if (!isUuid(id)) return new Response("Not found", { status: 404, headers: NOT_FOUND_HEADERS });
  const file = await publicStoryPhoto(id);
  if (!file) return new Response("Not found", { status: 404, headers: NOT_FOUND_HEADERS });
  const variant = request.nextUrl.searchParams.get("variant") === "thumb" ? "thumb" : "md";
  const content = await openFileContent(file, variant);
  if (!content) {
    logger.error("Stored object missing", { fileId: file.id, driver: file.storageDriver });
    return new Response("Not found", { status: 404, headers: NOT_FOUND_HEADERS });
  }
  if (notModified(request, content.etag)) {
    await content.body.cancel().catch(() => undefined);
    return new Response(null, { status: 304, headers: { ETag: content.etag, "Cache-Control": "no-cache" } });
  }
  const headers = buildFileHeaders({
    mimeType: content.mimeType,
    size: content.size,
    fileName: "story-photo",
    download: false,
    cacheControl: "no-cache",
    etag: content.etag,
    crossOriginResourcePolicy: "same-origin",
    noIndex: false,
  });
  headers.set("X-Robots-Tag", "noindex, noimageindex");
  return new Response(content.body, { status: 200, headers });
}
