import { CalendarCheck2, ClipboardCheck, Info, Languages } from "lucide-react";
import Link from "next/link";

import { intlLocale, splitAround } from "@/components/public/marketing-i18n";
import { CONTACT_BUTTON_STYLES } from "@/components/public/requirements/contact-buttons";
import { SendCvButton } from "@/components/public/seo-landing/blocks";
import { IfFeature } from "@/components/shared/if-feature";
import type { PublicLocale } from "@/i18n/config";
import { formatDate } from "@/lib/format";
import { PRACTICE_TESTS_PATH, practiceTestPath, practiceTestsForTrade } from "@/modules/practice-tests/content";
import type { TranslatedPracticeLocale } from "@/modules/practice-tests/locales";
import { featureOn } from "@/modules/settings/feature-gate";

import type { PracticeNextStepLabels, PracticeNoteLabels } from "./labels";

/**
 * Server blocks for the free practice tests (/practice-tests) and the links to them from other pages. Each block
 * that leads somewhere switchable checks its own feature, so callers can drop it in without extra checks.
 */

const TEXT_LINK = "inline-flex min-h-11 items-center gap-2 font-semibold text-teal-strong underline-offset-4 hover:underline";

const NOTE = "flex items-start gap-2 rounded-2xl border border-border bg-white p-4 text-sm text-foreground/85";

/** The "practice only" note on every practice test page, in the page language. */
export function PracticeOnlyNote({ labels }: { labels: PracticeNoteLabels }) {
  return (
    <p role="note" className={NOTE} data-testid="practice-only-note">
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-teal-strong" />
      <span>
        <strong className="font-semibold text-foreground">{labels.title}</strong> {labels.body}
      </span>
    </p>
  );
}

/** Next steps after a practice test: book a trade test (site.bookings) and send a CV (site.quick_apply). */
export function PracticeNextSteps({ labels }: { labels: PracticeNextStepLabels }) {
  return (
    <>
      <IfFeature feature="site.bookings">
        <Link href="/book" className={CONTACT_BUTTON_STYLES.outline} data-testid="practice-book">
          <CalendarCheck2 aria-hidden="true" />
          {labels.book}
        </Link>
      </IfFeature>
      <SendCvButton label={labels.sendCv} />
    </>
  );
}

/**
 * On a translated test: when the translation was checked, and a link to the English version, which stays the
 * reference. `text` holds "{date}"; the date is shown in the page language.
 */
export function PracticeTranslationNote({ locale, checkedOn, englishHref, text, linkText }: { locale: TranslatedPracticeLocale; checkedOn: string; englishHref: string; text: string; linkText: string }) {
  const [before, after] = splitAround(text, "date");
  return (
    <p role="note" className={NOTE} data-testid="practice-translation-note">
      <Languages aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-teal-strong" />
      <span>
        {before}
        {/* A date-only value: formatted in UTC so it never shifts a day. */}
        <time dateTime={checkedOn}>{formatDate(checkedOn, { locale: intlLocale(locale), timeZone: "UTC" })}</time>
        {after}{" "}
        <Link href={englishHref} hrefLang="en" className="font-semibold text-teal-strong underline underline-offset-4 hover:no-underline">
          {linkText}
        </Link>
      </span>
    </p>
  );
}

/** "This test is not yet available in తెలుగు": written in the language the visitor asked for. */
export function PracticeLanguageMissing({ requested, text }: { requested: PublicLocale; text: string }) {
  return (
    <p role="note" lang={requested} className={NOTE} data-testid="practice-language-missing">
      <Languages aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-teal-strong" />
      <span>{text}</span>
    </p>
  );
}

/** "Practise for the trade test" box on a /trade-jobs trade page: the trade's own test first, then site safety. */
export async function TradePracticeTests({ tradeSlug }: { tradeSlug: string }) {
  const tests = practiceTestsForTrade(tradeSlug);
  if (!tests.length || !(await featureOn("site.practice_tests"))) return null;
  return (
    <section aria-labelledby="practice-tests-heading" className="rounded-3xl border border-border bg-white p-6" data-testid="landing-practice-tests">
      <h2 id="practice-tests-heading" className="flex items-center gap-2 font-heading text-lg font-semibold text-navy">
        <ClipboardCheck aria-hidden="true" className="size-5 text-teal-strong" />
        Practise for the trade test
      </h2>
      <p className="mt-2 text-sm text-foreground/80">Free practice questions with every answer explained. No sign-up needed.</p>
      <ul className="mt-3 space-y-1">
        {tests.map((t) => (
          <li key={t.slug}>
            <Link href={practiceTestPath(t.slug)} className={TEXT_LINK}>
              {t.title}
              <span className="font-normal text-muted-foreground">({t.questions.length} questions)</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One link to the practice tests (used on /book). */
export async function PracticeTestsLink() {
  if (!(await featureOn("site.practice_tests"))) return null;
  return (
    <Link href={PRACTICE_TESTS_PATH} className={TEXT_LINK} data-testid="practice-tests-link">
      <ClipboardCheck aria-hidden="true" className="size-5" />
      Not sure you are ready? Try a free practice test
    </Link>
  );
}
