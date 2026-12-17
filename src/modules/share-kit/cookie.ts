/**
 * The vsg_via cookie (client-safe, pure): which share kit site the visitor came from, set by /go/<site>/<slug> and
 * read by /send-cv/submit so the CV carries cv_submissions.shareSite. It holds a site key only (never an id of the
 * visitor), lasts share_kit.link_days days, httpOnly and SameSite=Lax (it must survive the tap from WhatsApp or a job
 * site), Secure in production.
 */
import { SHARE_SITE_KEY_RE } from "@/db/schema/share-kit";

export const VIA_COOKIE = "vsg_via";

export type ViaCookie = {
  name: typeof VIA_COOKIE;
  value: string;
  options: { httpOnly: true; sameSite: "lax"; secure: boolean; path: "/"; maxAge: number };
};

/** The cookie for a site key, or null for a value that cannot be a key. `days` is clamped to 1..30. */
export function viaCookie(siteKey: string, opts: { days: number; production: boolean }): ViaCookie | null {
  if (!SHARE_SITE_KEY_RE.test(siteKey)) return null;
  const days = Math.min(30, Math.max(1, Math.trunc(opts.days) || 1));
  return { name: VIA_COOKIE, value: siteKey, options: { httpOnly: true, sameSite: "lax", secure: opts.production, path: "/", maxAge: days * 24 * 60 * 60 } };
}

/** The site key from the cookie value, or null when missing or not a valid key. */
export function readViaCookie(value: string | null | undefined): string | null {
  return typeof value === "string" && SHARE_SITE_KEY_RE.test(value) ? value : null;
}
