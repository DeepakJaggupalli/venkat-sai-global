/**
 * Client-safe types for the free practice tests (/practice-tests).
 *
 * Content rules (checked in content.test.ts and in review): plain English; only well-established fundamentals that
 * are true everywhere (no country-specific voltages, colour codes or legal limits, no brand names, no single
 * standard's numbers presented as universal); exactly one correct option; no promises of a job, visa or certificate.
 */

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
