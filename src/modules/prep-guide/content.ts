/**
 * Layout, links and official sources of the interview and trade test guide (client-safe, pure). The words are in
 * ./english.ts and ./translations; this file holds what is the same in every language.
 */
import { DEFAULT_LOCALE, isLocale, type PublicLocale } from "@/i18n/config";
import { practiceTestPath, practiceTestsIndexPath } from "@/modules/practice-tests/content";
import { isPracticeLocale, type PracticeLocale } from "@/modules/practice-tests/locales";
import { ARABIC_FOR_WORK_PATH } from "@/modules/seo-landing/content/arabic-phrases";
import { BEFORE_YOU_FLY_PATH, BEFORE_YOU_FLY_SOURCES } from "@/modules/seo-landing/content/before-you-fly";
import type { Source } from "@/modules/seo-landing/types";

import type { PrepLinkKey, PrepSectionLayout } from "./types";

export const PREP_GUIDE_PATH = "/prepare";

/**
 * The guide's page. `lang` adds `?lang=` (a language picked on the page or in a shared link, such as a WhatsApp
 * message in the person's language); without it the page follows the visitor's saved language. Sending `?lang=te`
 * is always safe: the page shows English with a note until the Telugu guide is checked.
 */
export function prepGuidePath(lang?: PracticeLocale): string {
  return lang ? `${PREP_GUIDE_PATH}?lang=${lang}` : PREP_GUIDE_PATH;
}

/** The day the official statements were last checked against their sources (shown in the review note). */
export const PREP_GUIDE_REVIEWED_ON = "2026-12-11";

/** Official sources: the before-you-fly ones (shared, never copied) and the Skill Verification Programme. */
export const PREP_SOURCES = {
  emigrate: BEFORE_YOU_FLY_SOURCES.emigrate,
  madad: BEFORE_YOU_FLY_SOURCES.madad,
  cyber: BEFORE_YOU_FLY_SOURCES.cyber,
  pdot: BEFORE_YOU_FLY_SOURCES.pdot,
  svp: { label: "NSDC: Skill Verification Programme", url: "https://nsdcindia.org/products/skill-verification-programme" },
} as const satisfies Record<string, Source>;

const S = PREP_SOURCES;

/** The sections in page order, with their style, sources and links. */
export const PREP_SECTIONS: readonly PrepSectionLayout[] = [
  { id: "how-it-works", style: "steps", sources: [], links: ["sendCv"] },
  { id: "interview", style: "bullets", sources: [], links: [] },
  { id: "trade-test", style: "bullets", sources: [S.svp], links: ["practiceTests", "book"] },
  { id: "bring", style: "checklist", sources: [], links: [] },
  { id: "checks", style: "bullets", sources: [], links: [] },
  { id: "safety", style: "bullets", sources: [], links: ["siteSafetyTest"] },
  { id: "answers", style: "qa", sources: [], links: [] },
  { id: "never-pay", style: "warning", sources: [S.emigrate, S.madad, S.cyber], links: ["verifyStaff", "safeRecruitment"] },
  { id: "after", style: "bullets", sources: [S.emigrate, S.pdot], links: ["beforeYouFly", "arabic", "verifyCertificate"] },
];

/** The "Get ready" links beside the guide. */
export const PREP_NEXT_LINKS: readonly PrepLinkKey[] = ["practiceTests", "book", "beforeYouFly", "arabic", "safeRecruitment", "verifyStaff"];

/**
 * Where a link goes. `lang` is the public language the visitor asked for with `?lang=`; each page that honours
 * `?lang=` gets the nearest language it has, as it would pick itself: /safe-recruitment has every public language,
 * the practice tests give English for Odia and Arabic, and /verify-staff stays bare for them so it follows the saved
 * language. The English-only pages are always bare.
 */
export function prepLinkHref(key: PrepLinkKey, lang?: PublicLocale): string {
  const practiceLang: PracticeLocale | undefined = lang && (isPracticeLocale(lang) ? lang : DEFAULT_LOCALE);
  const withLang = (path: string, value: string | undefined) => (value ? `${path}?lang=${value}` : path);
  switch (key) {
    case "sendCv":
      return "/send-cv";
    case "practiceTests":
      return practiceTestsIndexPath(practiceLang);
    case "siteSafetyTest":
      return practiceTestPath("site-safety", practiceLang);
    case "book":
      return "/book";
    case "beforeYouFly":
      return BEFORE_YOU_FLY_PATH;
    case "arabic":
      return ARABIC_FOR_WORK_PATH;
    case "safeRecruitment":
      return withLang("/safe-recruitment", lang);
    case "verifyStaff":
      return withLang("/verify-staff", isLocale(lang) ? lang : undefined);
    case "verifyCertificate":
      return "/verify-certificate";
  }
}
