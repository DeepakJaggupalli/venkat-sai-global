import "server-only";

import { sha256Hex } from "@/lib/crypto";
import { TRANSLATED_PRACTICE_LOCALES, type PracticeLocale, type TranslatedPracticeLocale } from "@/modules/practice-tests/locales";
import { formatReviewCode } from "@/modules/practice-tests/localise";
import type { TranslationReview } from "@/modules/practice-tests/types";

import { prepGuidePath } from "./content";
import { PREP_GUIDE_TEXT } from "./english";
import { PREP_GUIDE_TRANSLATIONS } from "./translations";
import { PREP_SECTION_IDS, type PrepGuideRegistry, type PrepGuideText, type PrepGuideTranslation } from "./types";

/**
 * Which language the guide is shown in, and the review gate that decides it (server-only: sha256Hex).
 *
 * The whole guide is one review unit per language. A Hindi or Telugu guide is public only when its `review` records a
 * native-speaker check whose code still matches the English plus the translation, and its structure matches the
 * English. Any later change to either unpublishes it until it is checked again (and fails translations.test.ts).
 *
 * Every function takes the registry and the English text as optional last arguments so tests can pass fixtures;
 * results for the real ones are memoised per language.
 */

/** published: checked and unchanged (public). draft: not checked yet. stale: changed since the check (not public). */
export type PrepTranslationState = "published" | "draft" | "stale";

/** A language's status for the Command Centre: "missing" when there is no translation. */
export type PrepTranslationStatus =
  | { state: "missing"; translation: null; code: null }
  | { state: PrepTranslationState; translation: PrepGuideTranslation; code: string };

/** The guide as shown: the text, the language actually shown, and the check behind it (null for English). */
export type ShownPrepGuide = { text: PrepGuideText; locale: PracticeLocale; review: TranslationReview | null };

export type PrepLanguageAlternates = Partial<Record<PracticeLocale, string>> & { "x-default": string };

/** Fingerprint of what the reviewer checks: the whole English guide and the whole translation, as 8 hex digits. */
export function prepGuideFingerprint(text: PrepGuideText, en: PrepGuideText = PREP_GUIDE_TEXT): string {
  return sha256Hex(JSON.stringify([en, text])).slice(0, 8).toUpperCase();
}

/** The review code ("3FA2-C91B") the sheet shows for the current text. */
export function prepReviewCode(text: PrepGuideText, en: PrepGuideText = PREP_GUIDE_TEXT): string {
  return formatReviewCode(prepGuideFingerprint(text, en));
}

/** The same number of intro paragraphs, and per section the same paragraphs, items, questions, list heading and note. */
export function prepStructureMatches(text: PrepGuideText, en: PrepGuideText = PREP_GUIDE_TEXT): boolean {
  if (text.intro.length !== en.intro.length) return false;
  return PREP_SECTION_IDS.every((id) => {
    const a = en.sections[id];
    const b = text.sections[id];
    return (
      !!b &&
      b.paragraphs.length === a.paragraphs.length &&
      b.items.length === a.items.length &&
      (b.qa?.length ?? 0) === (a.qa?.length ?? 0) &&
      (b.itemsHeading === undefined) === (a.itemsHeading === undefined) &&
      (b.note === undefined) === (a.note === undefined)
    );
  });
}

export function prepTranslationState(tr: PrepGuideTranslation, en: PrepGuideText = PREP_GUIDE_TEXT): PrepTranslationState {
  if (!tr.review) return "draft";
  return tr.review.code === prepReviewCode(tr.text, en) && prepStructureMatches(tr.text, en) ? "published" : "stale";
}

export function prepTranslationStatus(locale: TranslatedPracticeLocale, registry: PrepGuideRegistry = PREP_GUIDE_TRANSLATIONS, en: PrepGuideText = PREP_GUIDE_TEXT): PrepTranslationStatus {
  const translation = registry[locale];
  if (!translation) return { state: "missing", translation: null, code: null };
  return { state: prepTranslationState(translation, en), translation, code: prepReviewCode(translation.text, en) };
}

const shownMemo = new Map<PracticeLocale, ShownPrepGuide>();

/** The guide in the wanted language when that translation is published, else in English. */
export function prepGuideIn(locale: PracticeLocale, registry: PrepGuideRegistry = PREP_GUIDE_TRANSLATIONS, en: PrepGuideText = PREP_GUIDE_TEXT): ShownPrepGuide {
  const real = registry === PREP_GUIDE_TRANSLATIONS && en === PREP_GUIDE_TEXT;
  const cached = real ? shownMemo.get(locale) : undefined;
  if (cached) return cached;

  let shown: ShownPrepGuide = { text: en, locale: "en", review: null };
  if (locale !== "en") {
    const tr = registry[locale];
    if (tr?.review && prepTranslationState(tr, en) === "published") shown = { text: tr.text, locale, review: tr.review };
  }
  if (real) shownMemo.set(locale, shown);
  return shown;
}

/** English plus every language the guide is published in. */
export function prepPublishedLocales(registry: PrepGuideRegistry = PREP_GUIDE_TRANSLATIONS, en: PrepGuideText = PREP_GUIDE_TEXT): PracticeLocale[] {
  return ["en", ...TRANSLATED_PRACTICE_LOCALES.filter((l) => prepGuideIn(l, registry, en).locale === l)];
}

/** Canonical path in a language: bare for English, ?lang= otherwise. */
export function prepCanonicalPath(locale: PracticeLocale): string {
  return prepGuidePath(locale === "en" ? undefined : locale);
}

/**
 * hreflang alternates between the given (published) languages plus x-default English, or undefined when only English
 * exists. `toUrl` makes the paths absolute (the caller has the site URL).
 */
export function prepLanguageAlternates(locales: readonly PracticeLocale[], toUrl: (path: string) => string = (path) => path): PrepLanguageAlternates | undefined {
  if (!locales.some((l) => l !== "en")) return undefined;
  const english = toUrl(prepCanonicalPath("en"));
  const languages: Partial<Record<PracticeLocale, string>> = { en: english };
  for (const l of locales) languages[l] = toUrl(prepCanonicalPath(l));
  return { ...languages, "x-default": english };
}
