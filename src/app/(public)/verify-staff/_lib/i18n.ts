import "server-only";

import { DEFAULT_LOCALE, isLocale, LOCALES, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { overrideEach } from "@/modules/public-text/runtime";

/**
 * Translators for /verify-staff: the staff-check namespace and the public-safety strings it reuses (the promise and
 * the warning signs, never copied). `?lang=en|hi|te` picks the language for this page (shareable links) without
 * changing the visitor's saved choice; otherwise the saved People Portal language. Odia and Arabic visitors see English
 * (staff-check exists in en, hi and te only).
 */
export const STAFF_CHECK_LOCALES = LOCALES;

export function staffCheckT(locale: Locale): { t: TFunction; tSafety: TFunction } {
  const ns = (name: "staff-check" | "public-safety"): TFunction => {
    const messages = MESSAGES[locale][name];
    const fallback = MESSAGES[DEFAULT_LOCALE][name];
    return (key, vars) => translate(messages, fallback, key, vars, locale);
  };
  return { t: ns("staff-check"), tSafety: ns("public-safety") };
}

export async function getStaffCheckT(langParam?: string | string[]): Promise<{ t: TFunction; tSafety: TFunction; locale: Locale }> {
  const requested = Array.isArray(langParam) ? langParam[0] : langParam;
  const locale: Locale = isLocale(requested) ? requested : await getLocale();
  return { ...(await overrideEach(staffCheckT(locale), { t: "staff-check", tSafety: "public-safety" }, locale)), locale };
}

/** Canonical address of the page in a language (English is the bare path). */
export function canonicalVerifyStaffPath(locale: Locale): string {
  return locale === DEFAULT_LOCALE ? "/verify-staff" : `/verify-staff?lang=${locale}`;
}
