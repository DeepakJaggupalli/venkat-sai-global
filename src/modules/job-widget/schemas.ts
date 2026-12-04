import { z } from "zod";

import { slugify } from "@/lib/http";

/**
 * Options of the job openings widget (client-safe): the query string of /embed/openings, the Command Centre builder's
 * state and the snippet partners paste. A bad value never breaks the widget (a partner's page must never show an
 * error): each option falls back to its default on its own.
 */

export const WIDGET_THEMES = ["light", "dark"] as const;
export type WidgetTheme = (typeof WIDGET_THEMES)[number];

export const WIDGET_LIMIT = { min: 1, max: 10, default: 5 } as const;

/** Longest partner reference kept (it becomes utm_campaign on every link). */
const PARTNER_REF_MAX = 60;

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export type WidgetOptions = {
  /** Openings shown (1 to 10). */
  limit: number;
  /** Trade slug from the trades registry (src/modules/seo-landing), or null for every trade. */
  trade: string | null;
  /** ISO 3166-1 alpha-2 destination country, or null for every country. */
  country: string | null;
  theme: WidgetTheme;
  /** Partner reference (lower-case slug) sent as utm_campaign, or null. */
  ref: string | null;
};

/** "Govt ITI, Vizag" -> "govt-iti-vizag" (at most 60 characters); null when nothing usable is left. */
export function sanitizePartnerRef(value: string | null | undefined): string | null {
  return value ? slugify(value, PARTNER_REF_MAX) || null : null;
}

export const widgetParamsSchema = z.object({
  // Out-of-range numbers are clamped (a partner asking for 20 gets the most there is); anything else is the default.
  limit: z
    .string()
    .trim()
    .regex(/^\d{1,4}$/)
    .transform((value) => Math.min(WIDGET_LIMIT.max, Math.max(WIDGET_LIMIT.min, Number(value))))
    .catch(WIDGET_LIMIT.default),
  trade: z.string().trim().toLowerCase().max(60).regex(SLUG_RE).nullable().catch(null),
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).nullable().catch(null),
  theme: z.string().trim().toLowerCase().pipe(z.enum(WIDGET_THEMES)).catch("light"),
  ref: z.string().transform(sanitizePartnerRef).nullable().catch(null),
});

/** The widget options in a query string; anything missing or invalid takes its default. */
export function parseWidgetParams(search: URLSearchParams): WidgetOptions {
  return widgetParamsSchema.parse({
    limit: search.get("limit"),
    trade: search.get("trade"),
    country: search.get("country"),
    theme: search.get("theme"),
    ref: search.get("ref"),
  });
}
