import type { NextRequest } from "next/server";

import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";
import { OFFLINE_CACHE } from "@/modules/pwa/constants";
import { offlinePagesFor, offlineRefreshDays } from "@/modules/pwa/queries";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /offline/list?lang=en|hi|te (site.offline_tools): the public pages a phone should keep saved, for the refresh
 * that runs on the phone every offline_tools.refresh_days. Public data only (paths and numbers), the same for
 * everyone. 404 while the switch is off: the phone then removes its saved copies.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (await featureOff("site.offline_tools")) return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex", "Cache-Control": "no-store" } });
  const lang = request.nextUrl.searchParams.get("lang");
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const [pages, refreshDays] = await Promise.all([offlinePagesFor(locale), offlineRefreshDays()]);
  return Response.json({ version: OFFLINE_CACHE, refreshDays, paths: pages.map((page) => page.path) }, { headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
