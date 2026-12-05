/**
 * The free practice tests (client-safe, static): general site safety for every trade, then one test per trade.
 * Each test lives in ./questions/<slug>.ts and follows the content rules in ./types.ts.
 */
import { electrician } from "./questions/electrician";
import { hvacTechnician } from "./questions/hvac-technician";
import { pipeFitter } from "./questions/pipe-fitter";
import { plumber } from "./questions/plumber";
import { rigger } from "./questions/rigger";
import { scaffolder } from "./questions/scaffolder";
import { siteSafety } from "./questions/site-safety";
import { welder } from "./questions/welder";
import type { PracticeLocale } from "./locales";
import type { PracticeTest } from "./types";

export const PRACTICE_TESTS_PATH = "/practice-tests";

export const PRACTICE_TESTS: readonly PracticeTest[] = [siteSafety, welder, pipeFitter, electrician, plumber, hvacTechnician, rigger, scaffolder];

/**
 * A test's page. `lang` adds `?lang=` (a language picked on the page or in a shared link); without it the page
 * follows the visitor's saved language, so the sitemap, footer and trade pages link to the bare path.
 */
export function practiceTestPath(slug: string, lang?: PracticeLocale): string {
  return withLang(`${PRACTICE_TESTS_PATH}/${slug}`, lang);
}

/** The index page, with `?lang=` only when a language is given (see practiceTestPath). */
export function practiceTestsIndexPath(lang?: PracticeLocale): string {
  return withLang(PRACTICE_TESTS_PATH, lang);
}

function withLang(path: string, lang: PracticeLocale | undefined): string {
  return lang ? `${path}?lang=${lang}` : path;
}

export function practiceTestBySlug(slug: string): PracticeTest | undefined {
  return PRACTICE_TESTS.find((t) => t.slug === slug);
}

/** Tests to suggest on a /trade-jobs trade page: the trade's own test first, then the tests that suit every trade. */
export function practiceTestsForTrade(tradeSlug: string): PracticeTest[] {
  const own = PRACTICE_TESTS.filter((t) => t.trades !== "all" && t.trades.includes(tradeSlug));
  return [...own, ...PRACTICE_TESTS.filter((t) => t.trades === "all")];
}
