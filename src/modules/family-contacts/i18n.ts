import "server-only";

import { DEFAULT_LOCALE, isLocale, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import type { TFunction } from "@/i18n/server";

/**
 * Translator for the worker-family catalogue in an explicit language: the family's own language (messages, the
 * family page with ?lang) rather than the visitor's cookie. Missing keys fall back to English, then to the key, so
 * English messages from other modules (an ActionError text) pass through unchanged.
 */
export function familyT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]?.["worker-family"] ?? {};
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-family"] ?? {};
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

/** Staff wording for the catalogue keys whose worker text speaks to the worker ("your permission", "who are they to you"). */
const STAFF_WORDING: Record<string, string> = {
  "form.name": "Family member's name",
  "form.relation": "Relation to the worker",
  "form.phone": "Family member's mobile number",
  "form.consentTitle": "The worker's consent",
  "form.consentCheck": "The worker agreed to this",
  "errors.relation": "Choose the family member's relation to the worker.",
  "errors.consent": "Tick the box only after the worker agrees.",
  "errors.ownNumber": "This is the worker's own number. Add a family member's number.",
};

/** English for staff screens and staff actions: the catalogue's English, with staff wording where the two differ. */
export function staffFamilyT(): TFunction {
  const en = familyT(DEFAULT_LOCALE);
  return (key, vars) => STAFF_WORDING[key] ?? en(key, vars);
}

/** A supported language, or the fallback (?lang=… from a link, a stored value). */
export function familyLocale(value: unknown, fallback: Locale = DEFAULT_LOCALE): Locale {
  return typeof value === "string" && isLocale(value) ? value : fallback;
}
