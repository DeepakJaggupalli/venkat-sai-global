/**
 * Languages of the free practice tests (client-safe). English is the source and the reference for marking; Hindi and
 * Telugu are shown only for a test whose translation has a recorded native-speaker check (see localise.ts). The other
 * public languages (Odia, Arabic) get English: there is no trade reviewer for them.
 */
import type { Locale } from "@/i18n/config";

export const PRACTICE_LOCALES = ["en", "hi", "te"] as const satisfies readonly Locale[];
export type PracticeLocale = (typeof PRACTICE_LOCALES)[number];

/** Languages a practice test can be translated into (English is the source). */
export const TRANSLATED_PRACTICE_LOCALES = ["hi", "te"] as const satisfies readonly PracticeLocale[];
export type TranslatedPracticeLocale = (typeof TRANSLATED_PRACTICE_LOCALES)[number];

export function isPracticeLocale(value: string | null | undefined): value is PracticeLocale {
  return !!value && (PRACTICE_LOCALES as readonly string[]).includes(value);
}

export function isTranslatedPracticeLocale(value: string | null | undefined): value is TranslatedPracticeLocale {
  return !!value && (TRANSLATED_PRACTICE_LOCALES as readonly string[]).includes(value);
}
