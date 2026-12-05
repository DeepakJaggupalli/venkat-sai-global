/**
 * Client-safe types for the free practice tests (/practice-tests).
 *
 * Content rules (checked in content.test.ts and in review): plain English; only well-established fundamentals that
 * are true everywhere (no country-specific voltages, colour codes or legal limits, no brand names, no single
 * standard's numbers presented as universal); exactly one correct option; no promises of a job, visa or certificate.
 *
 * Translation rules (Hindi and Telugu; checked in translations.test.ts and by the native-speaker reviewer):
 * - Every question, option and explanation means the same as the English. Options keep the English order, and the
 *   right answer always comes from the English test, never from a translation.
 * - Abbreviations, standards, test positions, device and refrigerant codes stay in Latin letters (LATIN_TERMS in
 *   glossary.ts: MIG, TIG, SMAW, WPS, ASME, 6G, MCB, RCD, PPE, LOTO, R-22, ...). Numbers and unit symbols stay as in
 *   English (12 V, 3.5 kW, 45), with Western digits. The brand stays "Venkat Sai Global".
 * - Other trade words are written the way workers say them on site (often the English word in the local script),
 *   with a short explanation where needed. Plain spoken register, not literary.
 * - Hindi ends sentences with "।" and Telugu with "."; questions end with "?". No "!", no money, and no "best",
 *   "guarantee", "certified" or "100%".
 * - A translation is public only while `review` records a check whose code still matches the text (localise.ts).
 */
import type { TranslatedPracticeLocale } from "./locales";

export type PracticeQuestion = {
  /** Unique across every test, e.g. "welder-7". */
  id: string;
  question: string;
  /** Exactly four options, one of them correct. */
  options: readonly [string, string, string, string];
  /** Index (0-3) of the correct option. */
  correctIndex: 0 | 1 | 2 | 3;
  /** One or two sentences on why the correct option is right. */
  explanation: string;
};

export type PracticeTest = {
  /** URL slug under /practice-tests, e.g. "pipe-fitter". */
  slug: string;
  /** Short name for breadcrumbs and the social image, e.g. "Pipe fitter". */
  name: string;
  /** Page heading and share text name, e.g. "Pipe fitter practice test". */
  title: string;
  /** Page title without the brand (the layout adds " | Venkat Sai Global"). At most 50 characters. */
  metaTitle: string;
  /** Search result snippet, at most 158 characters. */
  metaDescription: string;
  /** One or two sentences for the card and the page intro. */
  summary: string;
  /** Who the test suits, shown on the card, e.g. "Pipe fitters". */
  suits: string;
  /** /trade-jobs trade slugs whose pages link to this test, or "all" for a test that suits every trade. */
  trades: "all" | readonly string[];
  questions: readonly PracticeQuestion[];
};

/** One question in another language. There is no correct index: marking always uses the English question. */
export type PracticeQuestionTranslation = {
  question: string;
  /** The same four options in the same order as the English question. */
  options: readonly [string, string, string, string];
  explanation: string;
};

/**
 * The recorded native-speaker check of a translation. The reviewer signs the printed review sheet, which carries the
 * review code; the developer copies these three values here. The signed sheet stays in the office file.
 */
export type TranslationReview = {
  /** Date of the check, YYYY-MM-DD. */
  checkedOn: string;
  /** The reviewer's role only, never a name or contact, e.g. "Telugu-speaking welding instructor". */
  checkedBy: string;
  /** Review code from the sheet ("3FA2-C91B"): formatReviewCode(translationFingerprint(test, translation)). */
  code: string;
};

/** A practice test in Hindi or Telugu (translations/<locale>/<slug>.ts). */
export type PracticeTestTranslation = {
  /** Slug of the English test it translates. */
  slug: string;
  locale: TranslatedPracticeLocale;
  /** null while the translation is a draft: drafts are never public. */
  review: TranslationReview | null;
  name: string;
  title: string;
  /** At most 50 characters (code points). */
  metaTitle: string;
  /** At most 158 characters (code points). */
  metaDescription: string;
  summary: string;
  suits: string;
  /** Keyed by the English question id. */
  questions: Readonly<Record<string, PracticeQuestionTranslation>>;
};

/** Every translation, per language (translations/index.ts; tests pass their own). */
export type PracticeTranslationRegistry = Readonly<Record<TranslatedPracticeLocale, readonly PracticeTestTranslation[]>>;
