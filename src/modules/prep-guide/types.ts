/**
 * Client-safe types for the interview and trade test preparation guide (/prepare).
 *
 * Content rules (checked in content.test.ts and in review): plain English for workers; hedged wording about how the
 * office works ("usually", "some employers"); no digits, so no statistics, salaries, durations or success rates; no
 * "best", "guarantee", "certified" or "100%"; no money; no promise of a job, visa or result. Every legal or process
 * sentence (eMigrate, MADAD, cyber crime, ECR, PDOT, Skill Verification Programme) sits in a section with an official
 * source. Trade test results are a "Venkat Sai assessment", never a government certificate. Switchable pages (practice
 * tests, bookings, before you fly, Arabic for work, verify our staff) are reached only through the filtered links in
 * `labels.links`, never named in the body text, so a switched-off page leaves no dangling sentence.
 *
 * Translation rules (Hindi and Telugu; checked in translations.test.ts and by the native-speaker reviewer):
 * - The same structure as the English (intro, paragraphs, items and questions; the same optional list heading and
 *   closing note), every string translated and never empty.
 * - Hindi in Devanagari and Telugu in Telugu script, with Western digits. The terms in PREP_LATIN_TERMS (glossary.ts:
 *   PPE, LOTO, ECR, PDOT, eMigrate, MADAD, CV, WhatsApp, UAE, PDF, Venkat Sai) stay exactly as in English, and so do the
 *   placeholders ("{date}").
 * - A string that ends with "." in English ends with "।" (Hindi) or "." (Telugu); questions end with "?"; labels that
 *   end with ":" keep it. No "!", no money, no "best / guarantee / certified / 100%" or their Hindi and Telugu words.
 * - Plain spoken register; trade words as workers say them on site.
 * - The whole guide is one review unit per language: it is public only while `review` records a check whose code
 *   still matches the English and the translation (localise.ts).
 */
import type { TranslatedPracticeLocale } from "@/modules/practice-tests/locales";
import type { TranslationReview } from "@/modules/practice-tests/types";
import type { Source } from "@/modules/seo-landing/types";

/** The sections, in page order. Each heading gets the anchor `#prep-<id>`. */
export const PREP_SECTION_IDS = ["how-it-works", "interview", "trade-test", "bring", "checks", "safety", "answers", "never-pay", "after"] as const;
export type PrepSectionId = (typeof PREP_SECTION_IDS)[number];

/** Pages the guide links to. Each one is shown only while its own switch is on (filterLinks on the page). */
export const PREP_LINK_KEYS = ["sendCv", "practiceTests", "siteSafetyTest", "book", "beforeYouFly", "arabic", "safeRecruitment", "verifyStaff", "verifyCertificate"] as const;
export type PrepLinkKey = (typeof PREP_LINK_KEYS)[number];

/** steps: numbered list; bullets: plain list; checklist: tick boxes (printable); qa: question cards; warning: highlighted card. */
export type PrepSectionStyle = "steps" | "bullets" | "checklist" | "qa" | "warning";

export type PrepQa = { question: string; answer: string };

export type PrepSectionText = {
  heading: string;
  paragraphs: readonly string[];
  items: readonly string[];
  /** Sub-heading above the items (the "answers" section: questions the worker can ask). */
  itemsHeading?: string;
  qa?: readonly PrepQa[];
  /** Closing line after the items (for example originals versus photocopies). */
  note?: string;
};

/** Every word of the page around the sections, so one native-speaker check covers everything a worker reads. */
export type PrepGuideLabels = {
  breadcrumbHome: string;
  breadcrumb: string;
  language: string;
  print: string;
  whatsapp: string;
  /** Prefilled WhatsApp message: generic, no personal data. */
  whatsappMessage: string;
  onThisPage: string;
  /** "Source:" before one official link. */
  source: string;
  /** "Sources:" before several. */
  sources: string;
  /** Screen-reader end of an official link, e.g. "(opens in a new tab)". */
  newTab: string;
  /** Lead-in of each answer in the questions section. */
  honestAnswer: string;
  /** Translation note; has "{date}". */
  checked: string;
  readEnglish: string;
  /** Review note at the end; has "{date}". */
  reviewNote: string;
  nextHeading: string;
  links: Readonly<Record<PrepLinkKey, string>>;
};

export type PrepGuideText = {
  /** Page title without the brand. At most 50 characters (code points). */
  metaTitle: string;
  /** Search result snippet. At most 158 characters (code points). */
  metaDescription: string;
  eyebrow: string;
  h1: string;
  intro: readonly string[];
  sections: Readonly<Record<PrepSectionId, PrepSectionText>>;
  labels: PrepGuideLabels;
};

/** The guide in Hindi or Telugu (translations/<locale>.ts). */
export type PrepGuideTranslation = {
  locale: TranslatedPracticeLocale;
  /** null while the translation is a draft: drafts are never public. */
  review: TranslationReview | null;
  text: PrepGuideText;
};

/** One translation per language, or null when there is none (translations/index.ts; tests pass their own). */
export type PrepGuideRegistry = Readonly<Record<TranslatedPracticeLocale, PrepGuideTranslation | null>>;

/** How a section is laid out: its style, official sources and links (the same in every language). */
export type PrepSectionLayout = {
  id: PrepSectionId;
  style: PrepSectionStyle;
  sources: readonly Source[];
  links: readonly PrepLinkKey[];
};
