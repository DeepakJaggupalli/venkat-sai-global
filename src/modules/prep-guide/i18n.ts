import "server-only";

import { fillLabel } from "@/components/public/practice-tests/labels";
import { DEFAULT_LOCALE, PUBLIC_LOCALE_LABELS } from "@/i18n/config";
import { getPublicLocale } from "@/i18n/server";
import { pickPracticeLocale, type PracticeLanguage } from "@/modules/practice-tests/i18n";
import type { TranslatedPracticeLocale } from "@/modules/practice-tests/locales";
import { featureOn } from "@/modules/settings/feature-gate";

import { PREP_LANGUAGE_MISSING } from "./translations";

/**
 * The visitor's guide language, chosen as on the practice tests: `?lang=` (never written to a cookie), then the saved
 * language, then English; an explicit Odia or Arabic gives English. English with `enabled: false` while
 * site.prep_guide_languages is off. Whether the language is really shown depends on the review gate (localise.ts).
 */
export async function resolvePrepLanguage(param: string | string[] | null | undefined): Promise<PracticeLanguage> {
  if (!(await featureOn("site.prep_guide_languages"))) return { requested: DEFAULT_LOCALE, locale: DEFAULT_LOCALE, explicit: false, enabled: false };
  return { ...pickPracticeLocale(param, await getPublicLocale()), enabled: true };
}

/** "This guide is not yet available in తెలుగు", in the language asked for. */
export function prepLanguageMissing(locale: TranslatedPracticeLocale): string {
  return fillLabel(PREP_LANGUAGE_MISSING[locale], { language: PUBLIC_LOCALE_LABELS[locale].label });
}
