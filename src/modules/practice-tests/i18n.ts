import "server-only";

import type { PracticeNextStepLabels, PracticeNoteLabels, PracticeQuizLabels } from "@/components/public/practice-tests/labels";
import { BRAND } from "@/config/site";
import { DEFAULT_LOCALE, isPublicLocale, translate, type PublicLocale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getPublicLocale, type TFunction } from "@/i18n/server";
import { featureOn } from "@/modules/settings/feature-gate";

import { isPracticeLocale, type PracticeLocale } from "./locales";

/**
 * Language of the practice test pages and their translated chrome (catalogue `practice-tests`, en/hi/te). Question
 * content is not in the catalogue: it lives in ./translations and goes public only once checked (./localise.ts).
 * Client components get plain-string labels: functions cannot cross to the client.
 */

export type PracticeLanguageChoice = {
  /** The language asked for: a valid `?lang=`, otherwise the visitor's saved language. */
  requested: PublicLocale;
  /** The practice language wanted: `requested` when it is en/hi/te, otherwise English. */
  locale: PracticeLocale;
  /** True when `?lang=` named a public language (links then carry it on, so the choice sticks across pages). */
  explicit: boolean;
};

export type PracticeLanguage = PracticeLanguageChoice & { enabled: boolean };

/**
 * `?lang=` first (an on-page switch or a shared link; it never changes the saved preference), then the saved language,
 * then English. An explicit but unsupported public language (Odia, Arabic) gives English: it does not fall through to
 * the saved one. A value that is not a public language is ignored.
 */
export function pickPracticeLocale(param: string | string[] | null | undefined, saved: PublicLocale): PracticeLanguageChoice {
  const value = Array.isArray(param) ? param[0] : param;
  const explicit = isPublicLocale(value);
  const requested: PublicLocale = explicit ? value : saved;
  return { requested, locale: isPracticeLocale(requested) ? requested : DEFAULT_LOCALE, explicit };
}

/** The visitor's practice language. English with `enabled: false` while site.practice_tests_languages is off. */
export async function resolvePracticeLanguage(param: string | string[] | null | undefined): Promise<PracticeLanguage> {
  if (!(await featureOn("site.practice_tests_languages"))) return { requested: DEFAULT_LOCALE, locale: DEFAULT_LOCALE, explicit: false, enabled: false };
  return { ...pickPracticeLocale(param, await getPublicLocale()), enabled: true };
}

/** Translator for the `practice-tests` catalogue; missing keys fall back to English. */
export function practiceTranslator(locale: PracticeLocale): TFunction {
  const messages = MESSAGES[locale]["practice-tests"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["practice-tests"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

/** Quiz labels. The share text gets the test title, brand and page link here; the browser fills in the score. */
export function practiceQuizLabels(t: TFunction, { title, shareUrl }: { title: string; shareUrl: string }): PracticeQuizLabels {
  return {
    heading: t("quiz.heading"),
    intro: t("quiz.intro"),
    submit: t("quiz.submit"),
    progress: t("quiz.progress"),
    score: t("quiz.score"),
    percent: t("quiz.percent"),
    band: { "80-100": t("quiz.band.high"), "50-79": t("quiz.band.mid"), "0-49": t("quiz.band.low") },
    retry: t("quiz.retry"),
    share: t("quiz.share"),
    shareSr: t("quiz.shareSr"),
    shareText: t("quiz.shareText", { title, brand: BRAND.name, url: shareUrl }),
    yourAnswers: t("quiz.yourAnswers"),
    right: t("quiz.right"),
    wrong: t("quiz.wrong"),
    notAnswered: t("quiz.notAnswered"),
    yourAnswer: t("quiz.yourAnswer"),
    rightAnswer: t("quiz.rightAnswer"),
  };
}

export function practiceNoteLabels(t: TFunction): PracticeNoteLabels {
  return { title: t("note.title"), body: t("note.body") };
}

export function practiceNextStepLabels(t: TFunction): PracticeNextStepLabels {
  return { book: t("next.book"), sendCv: t("next.sendCv") };
}
