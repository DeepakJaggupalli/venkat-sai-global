import type { Locale } from "@/i18n/config";

/** Route contract of "Verify our staff" (client-safe). */
export const VERIFY_STAFF_PATH = "/verify-staff";
export const VERIFY_STAFF_REPORT_PATH = "/verify-staff/report";
export const STAFF_CHECK_ADMIN_PATH = "/admin/staff-check";
export const STAFF_CHECK_NEW_HREF = "/admin/staff-check/new";
export const FRAUD_REPORT_QUEUE_HREF = "/admin/support?category=fraud_report";

/** The public page in an explicit language (a saved language would otherwise win), optionally at a section. */
export function verifyStaffHref(locale: Locale, hash?: "check" | "report"): string {
  return `${VERIFY_STAFF_PATH}?lang=${locale}${hash ? `#${hash}` : ""}`;
}

export function staffCheckAdminHref(id?: string): string {
  return id ? `${STAFF_CHECK_ADMIN_PATH}/${id}` : STAFF_CHECK_ADMIN_PATH;
}
