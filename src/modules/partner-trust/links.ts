import type { Locale } from "@/i18n/config";

/** Route contract of "Sourcing partner trust" (client-safe; no server imports). */
export const PARTNER_TRUST_PATH = "/admin/partners/trust";
export const RECRUITER_CONDUCT_PATH = "/recruiter/conduct";

/** The Command Centre trust page of one partner (organisation id), optionally at a section. */
export function partnerTrustHref(organizationId?: string, hash?: "referrals" | "reports" | "public-check" | "conduct"): string {
  if (!organizationId) return PARTNER_TRUST_PATH;
  return `${PARTNER_TRUST_PATH}/${organizationId}${hash ? `#${hash}` : ""}`;
}

/** The Partner Portal code of conduct page; `next` is where to go after accepting (validated again on the server). */
export function recruiterConductHref(next?: string): string {
  return next ? `${RECRUITER_CONDUCT_PATH}?next=${encodeURIComponent(next)}` : RECRUITER_CONDUCT_PATH;
}

/**
 * The public report form with "A Venkat Sai sourcing partner or agent asked me for money" chosen: `/verify-staff?about=partner#report`,
 * or with an explicit language (`?lang=hi&about=partner#report`) so a saved language cannot override the one shown.
 */
export function partnerMoneyReportHref(locale?: Locale): string {
  return `/verify-staff?${locale ? `lang=${locale}&` : ""}about=partner#report`;
}
