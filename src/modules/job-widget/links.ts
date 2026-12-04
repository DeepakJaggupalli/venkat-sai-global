import { BRAND } from "@/config/site";
import { escapeHtml } from "@/modules/notifications/render";

import { sanitizePartnerRef, WIDGET_LIMIT, type WidgetOptions } from "./schemas";

/**
 * Links of the job openings widget (client-safe): the widget address for a set of options, the snippet partners paste,
 * and the UTM-tagged links inside the widget.
 */

/** The page partner websites frame (src/app/embed/openings/route.ts). */
export const EMBED_OPENINGS_PATH = "/embed/openings";

/** iframe height in the snippet: header, about five openings and the footer; longer lists scroll inside the box. */
export const EMBED_HEIGHT = 460;

export const EMBED_TITLE = `Latest openings from ${BRAND.name}`;

/** Every widget link carries these, so visits show in Analytics, Traffic sources (utm_campaign = the partner). */
export const WIDGET_UTM = { source: "job_widget", medium: "embed" } as const;

/** Path and query of the widget for these options (default values are left out). */
export function embedPath(options: WidgetOptions): string {
  const params = new URLSearchParams();
  if (options.limit !== WIDGET_LIMIT.default) params.set("limit", String(options.limit));
  if (options.trade) params.set("trade", options.trade);
  if (options.country) params.set("country", options.country);
  if (options.theme !== "light") params.set("theme", options.theme);
  const ref = sanitizePartnerRef(options.ref);
  if (ref) params.set("ref", ref);
  const query = params.toString();
  return query ? `${EMBED_OPENINGS_PATH}?${query}` : EMBED_OPENINGS_PATH;
}

/** The HTML partners paste where the box should appear (`src` is the absolute widget address). */
export function embedSnippet(src: string): string {
  return `<iframe src="${escapeHtml(src)}" width="100%" height="${EMBED_HEIGHT}" style="border:0" loading="lazy" title="${escapeHtml(EMBED_TITLE)}"></iframe>`;
}

/** A path on this site with the widget's UTM tags, plus the partner as utm_campaign when there is one. */
export function trackedPath(path: string, ref: string | null): string {
  const url = new URL(path, "https://widget.invalid");
  url.searchParams.set("utm_source", WIDGET_UTM.source);
  url.searchParams.set("utm_medium", WIDGET_UTM.medium);
  const campaign = sanitizePartnerRef(ref);
  if (campaign) url.searchParams.set("utm_campaign", campaign);
  return `${url.pathname}${url.search}`;
}
