import { indexNowKey } from "@/lib/indexnow";

/** GET /indexnow-key.txt — the IndexNow key (proves to search engines that submissions come from this site). */
export function GET(): Response {
  return new Response(indexNowKey(), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" } });
}
