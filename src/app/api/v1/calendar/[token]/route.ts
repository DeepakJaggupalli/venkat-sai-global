import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { getRequestMeta } from "@/lib/request";
import { buildFeed } from "@/modules/office-calendar/service";
import { readFeedToken } from "@/modules/office-calendar/tokens";
import { featureOff } from "@/modules/settings/feature-gate";

export const dynamic = "force-dynamic";

/** Per link and per network, per hour: calendar apps refresh every few hours, a person a few times more. */
const LINK_LIMIT = 60;
const NETWORK_LIMIT = 600;
const WINDOW_SECONDS = 3600;

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" };

function notFound(): Response {
  return new Response("Not found", { status: 404, headers: PRIVATE_HEADERS });
}

function tooMany(resetAt: Date): Response {
  const wait = Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000));
  return new Response("Too many requests. Please try again later.", { status: 429, headers: { ...PRIVATE_HEADERS, "Retry-After": String(wait) } });
}

/**
 * GET (and HEAD) /api/v1/calendar/<token>.ics: a staff member's private office calendar for Google Calendar, Outlook
 * or an iPhone. No session: the signed token is the proof, and the route only reads. Every refusal (switch off,
 * forged or replaced link, stopped, expired, account not active staff, two-factor missing) is the same 404. The token
 * and the URL are never logged.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  try {
    if (await featureOff("ops.office_calendar", "ops.office_calendar_feed")) return notFound();
    const claims = readFeedToken((await params).token);
    // A link past its 365 days is refused before it can use up any bucket.
    if (!claims || claims.pastCap) return notFound();
    const meta = await getRequestMeta();
    // One bucket per issued link: every new, stopped or remade link has a higher version, so reads of an old copy
    // (a lost phone, a leaked URL) never use up the bucket of the link that replaced it.
    const perLink = await rateLimit(`calendar-feed:${claims.feedId}:v${claims.version}`, LINK_LIMIT, WINDOW_SECONDS);
    if (!perLink.allowed) return tooMany(perLink.resetAt);
    const perNetwork = await rateLimit(`calendar-feed-ip:${meta.ipHash ?? "unknown"}`, NETWORK_LIMIT, WINDOW_SECONDS);
    if (!perNetwork.allowed) return tooMany(perNetwork.resetAt);
    const body = await buildFeed(claims);
    if (body === null) return notFound();
    return new Response(body, {
      status: 200,
      headers: { ...PRIVATE_HEADERS, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'inline; filename="venkat-sai-office-calendar.ics"' },
    });
  } catch (error) {
    logger.error("Office calendar feed failed", { error });
    return new Response("The calendar could not be made. Please try again later.", { status: 500, headers: PRIVATE_HEADERS });
  }
}

/** Some calendar apps ask with HEAD first; Next sends the same answer without the body. */
export const HEAD = GET;
