/**
 * Which language a practice test is shown in, and the review gate that decides it (client-safe, pure).
 *
 * A Hindi or Telugu translation is public only when its `review` records a native-speaker check whose code still
 * matches the text. The code is an FNV-1a fingerprint of the English questions (with the answer key) plus the whole
 * translation, so any later change to either unpublishes the translation until it is checked again (and fails
 * translations.test.ts). Marking always uses the English ids, option order and correct index.
 *
 * Every lookup takes the registry as its last argument so tests can pass fixtures; results for the real registry
 * are memoised per test object.
 */
import { PRACTICE_TESTS, practiceTestPath, practiceTestsIndexPath } from "./content";
import { TRANSLATED_PRACTICE_LOCALES, type PracticeLocale, type TranslatedPracticeLocale } from "./locales";
import { PRACTICE_TRANSLATIONS } from "./translations";
import type { PracticeQuestion, PracticeTest, PracticeTestTranslation, PracticeTranslationRegistry, TranslationReview } from "./types";

/** published: checked and unchanged (public). draft: not checked yet. stale: changed since the check (not public). */
export type TranslationState = "published" | "draft" | "stale";

/** A test as shown: the localised content, the language actually shown, and the check behind it (null for English). */
export type ShownPracticeTest = { test: PracticeTest; locale: PracticeLocale; review: TranslationReview | null };

/** A translation's status for the Command Centre: "missing" when there is no translation file. */
export type PracticeTranslationStatus =
  | { state: "missing"; translation: null; code: null }
  | { state: TranslationState; translation: PracticeTestTranslation; code: string };

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** FNV-1a (32-bit) over the UTF-8 bytes, as 8 upper-case hex digits. */
function fnv1a(text: string): string {
  let hash = FNV_OFFSET;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash.toString(16).toUpperCase().padStart(8, "0");
}

/**
 * Fingerprint of what the reviewer checks: the English questions with their answer key, the translated test details
 * and the translated questions in English order (null where one is missing). The English test details (meta title,
 * summary, ...) are left out: editing them does not change what the translation says.
 */
export function translationFingerprint(test: PracticeTest, tr: PracticeTestTranslation): string {
  return fnv1a(
    JSON.stringify([
      test.questions.map((q) => [q.id, q.question, q.options, q.correctIndex, q.explanation]),
      [tr.name, tr.title, tr.metaTitle, tr.metaDescription, tr.summary, tr.suits],
      test.questions.map((q) => {
        const t = tr.questions[q.id];
        return t ? [t.question, t.options, t.explanation] : null;
      }),
    ]),
  );
}

/** "3FA28C1B" -> "3FA2-8C1B": easier to read aloud and to compare on paper. */
export function formatReviewCode(fingerprint: string): string {
  return `${fingerprint.slice(0, 4)}-${fingerprint.slice(4, 8)}`;
}

/** The review code the sheet shows for the current text. */
export function reviewCode(test: PracticeTest, tr: PracticeTestTranslation): string {
  return formatReviewCode(translationFingerprint(test, tr));
}

/** Every English question translated, and nothing else. */
function isComplete(test: PracticeTest, tr: PracticeTestTranslation): boolean {
  const ids = Object.keys(tr.questions);
  return ids.length === test.questions.length && test.questions.every((q) => Object.hasOwn(tr.questions, q.id));
}

export function translationState(test: PracticeTest, tr: PracticeTestTranslation): TranslationState {
  if (!tr.review) return "draft";
  return isComplete(test, tr) && tr.review.code === reviewCode(test, tr) ? "published" : "stale";
}

export function findTranslation(slug: string, locale: TranslatedPracticeLocale, registry: PracticeTranslationRegistry = PRACTICE_TRANSLATIONS): PracticeTestTranslation | undefined {
  return registry[locale].find((t) => t.slug === slug);
}

export function practiceTranslationStatus(test: PracticeTest, locale: TranslatedPracticeLocale, registry: PracticeTranslationRegistry = PRACTICE_TRANSLATIONS): PracticeTranslationStatus {
  const translation = findTranslation(test.slug, locale, registry);
  if (!translation) return { state: "missing", translation: null, code: null };
  return { state: translationState(test, translation), translation, code: reviewCode(test, translation) };
}

/** The test with the translated text: English ids, option order, correct index and trades. */
export function localisePracticeTest(test: PracticeTest, tr: PracticeTestTranslation): PracticeTest {
  return {
    ...test,
    name: tr.name,
    title: tr.title,
    metaTitle: tr.metaTitle,
    metaDescription: tr.metaDescription,
    summary: tr.summary,
    suits: tr.suits,
    questions: test.questions.map((q): PracticeQuestion => {
      const t = tr.questions[q.id];
      return t ? { ...q, question: t.question, options: t.options, explanation: t.explanation } : q;
    }),
  };
}

const shownMemo = new WeakMap<PracticeTest, Partial<Record<PracticeLocale, ShownPracticeTest>>>();

/** The test in the wanted language when that translation is published, else in English. */
export function practiceTestIn(test: PracticeTest, locale: PracticeLocale, registry: PracticeTranslationRegistry = PRACTICE_TRANSLATIONS): ShownPracticeTest {
  const memo = registry === PRACTICE_TRANSLATIONS ? shownMemo.get(test) : undefined;
  const cached = memo?.[locale];
  if (cached) return cached;

  let shown: ShownPracticeTest = { test, locale: "en", review: null };
  if (locale !== "en") {
    const tr = findTranslation(test.slug, locale, registry);
    if (tr?.review && translationState(test, tr) === "published") shown = { test: localisePracticeTest(test, tr), locale, review: tr.review };
  }
  if (registry === PRACTICE_TRANSLATIONS) shownMemo.set(test, { ...memo, [locale]: shown });
  return shown;
}

/** English plus every language the test is published in. */
export function publishedLocales(test: PracticeTest, registry: PracticeTranslationRegistry = PRACTICE_TRANSLATIONS): PracticeLocale[] {
  return ["en", ...TRANSLATED_PRACTICE_LOCALES.filter((l) => practiceTestIn(test, l, registry).locale === l)];
}

/** English plus every language with at least one published test (the index page's languages). */
export function offeredLocales(registry: PracticeTranslationRegistry = PRACTICE_TRANSLATIONS, tests: readonly PracticeTest[] = PRACTICE_TESTS): PracticeLocale[] {
  return ["en", ...TRANSLATED_PRACTICE_LOCALES.filter((l) => tests.some((t) => practiceTestIn(t, l, registry).locale === l))];
}

/** Canonical path of a test (or of the index when slug is null) in a language: bare for English, ?lang= otherwise. */
export function practiceCanonicalPath(slug: string | null, locale: PracticeLocale): string {
  const lang = locale === "en" ? undefined : locale;
  return slug ? practiceTestPath(slug, lang) : practiceTestsIndexPath(lang);
}

export type PracticeLanguageAlternates = Partial<Record<PracticeLocale, string>> & { "x-default": string };

/**
 * hreflang alternates between the given (published) languages plus x-default English, or undefined when only English
 * exists. `toUrl` makes the paths absolute (the caller has the site URL).
 */
export function practiceLanguageAlternates(slug: string | null, locales: readonly PracticeLocale[], toUrl: (path: string) => string = (path) => path): PracticeLanguageAlternates | undefined {
  if (!locales.some((l) => l !== "en")) return undefined;
  const english = toUrl(practiceCanonicalPath(slug, "en"));
  const languages: Partial<Record<PracticeLocale, string>> = { en: english };
  for (const l of locales) languages[l] = toUrl(practiceCanonicalPath(slug, l));
  return { ...languages, "x-default": english };
}
