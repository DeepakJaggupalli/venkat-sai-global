import type { NextRequest } from "next/server";

import { logger } from "@/lib/logger";
import { loadWidgetView } from "@/modules/job-widget/queries";
import { renderWidgetPage } from "@/modules/job-widget/render";
import { parseWidgetParams } from "@/modules/job-widget/schemas";
import { noticeView } from "@/modules/job-widget/view";

/**
 * At most about 10 minutes old (the Command Centre tells staff so): shared caches (CDN) keep the widget fresh for 5
 * minutes and may serve it for 4 more while they refresh it, and browsers keep it for 1. It is the same for every
 * visitor and never reads cookies, so it does not vary on them.
 */
const CACHE_CONTROL = "public, max-age=60, s-maxage=300, stale-while-revalidate=240";

function htmlResponse(html: string, cacheControl: string): Response {
  return new Response(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": cacheControl, "X-Robots-Tag": "noindex" },
  });
}

/**
 * GET /embed/openings?limit=&trade=&country=&theme=&ref= — the latest openings box that ITIs, polytechnics and partner
 * websites show in an iframe (snippet from Command Centre, Content, Job widget).
 *
 * A route handler rather than a page: the site layouts add the cookie banner, analytics and client scripts, and this
 * box must be a small script-free page that sets no cookies. Always HTTP 200 (a partner's page never shows an error):
 * while switched off, with nothing to show or when loading fails it is a neutral box linking to the website. Only this
 * path may be framed by other sites (src/proxy.ts frame-ancestors; next.config.ts leaves out X-Frame-Options).
 */
export async function GET(request: NextRequest): Promise<Response> {
  const options = parseWidgetParams(request.nextUrl.searchParams);
  try {
    return htmlResponse(renderWidgetPage(await loadWidgetView(options)), CACHE_CONTROL);
  } catch (error) {
    logger.warn("Job widget could not be loaded", { error });
    return htmlResponse(renderWidgetPage(noticeView(options, "unavailable")), "no-store");
  }
}
