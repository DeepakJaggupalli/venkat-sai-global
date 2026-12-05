import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/public/json-ld";
import { LanguageSwitch } from "@/components/public/language-switch";
import { PageHero } from "@/components/public/page-hero";
import { PracticeLanguageMissing, PracticeNextSteps, PracticeOnlyNote, PracticeTranslationNote } from "@/components/public/practice-tests/blocks";
import { PracticeQuiz } from "@/components/public/practice-tests/practice-quiz";
import { publicLocaleProps } from "@/components/public/public-locale";
import { LinkChips } from "@/components/public/seo-landing/blocks";
import { buildPageMetadata } from "@/components/public/server";
import { PUBLIC_LOCALE_LABELS } from "@/i18n/config";
import { absoluteUrl } from "@/lib/env";
import type { SearchParams } from "@/lib/http";
import { PRACTICE_TESTS, practiceTestBySlug, practiceTestPath, practiceTestsIndexPath } from "@/modules/practice-tests/content";
import { practiceNextStepLabels, practiceNoteLabels, practiceQuizLabels, practiceTranslator, resolvePracticeLanguage } from "@/modules/practice-tests/i18n";
import { isTranslatedPracticeLocale, type PracticeLocale } from "@/modules/practice-tests/locales";
import { practiceCanonicalPath, practiceLanguageAlternates, practiceTestIn, publishedLocales } from "@/modules/practice-tests/localise";
import type { PracticeTest } from "@/modules/practice-tests/types";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { requireFeature } from "@/modules/settings/feature-gate";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<SearchParams> };

export function generateStaticParams(): { slug: string }[] {
  return PRACTICE_TESTS.map((t) => ({ slug: t.slug }));
}

/**
 * The test in the visitor's practice language when that translation is published (checked and unchanged), else in
 * English. `locales` is English plus the published languages of this test (the switch and the hreflang alternates).
 */
async function testLanguage(base: PracticeTest, searchParams: Props["searchParams"]) {
  const lang = await resolvePracticeLanguage((await searchParams).lang);
  const shown = practiceTestIn(base, lang.locale);
  const locales: PracticeLocale[] = lang.enabled ? publishedLocales(base) : ["en"];
  return { lang, shown, locales, t: practiceTranslator(shown.locale) };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const base = practiceTestBySlug(slug);
  if (!base) return { title: "Practice tests" };
  const { shown, locales } = await testLanguage(base, searchParams);
  const metadata = buildPageMetadata({ title: shown.test.metaTitle, description: shown.test.metaDescription, path: practiceCanonicalPath(base.slug, shown.locale) });
  const languages = practiceLanguageAlternates(base.slug, locales, absoluteUrl);
  return languages ? { ...metadata, alternates: { ...metadata.alternates, languages } } : metadata;
}

/** One free practice test: the questions, marked in the browser, then the score, the explanations and next steps. */
export default async function PracticeTestPage({ params, searchParams }: Props) {
  await requireFeature("site.practice_tests");
  const { slug } = await params;
  const base = practiceTestBySlug(slug);
  if (!base) notFound();
  const { lang, shown, locales, t } = await testLanguage(base, searchParams);
  const { test } = shown;
  // The share link and canonical carry the language shown, so a Telugu share opens Telugu.
  const url = absoluteUrl(practiceCanonicalPath(test.slug, shown.locale));
  // A language picked on the page or in a link carries on to the other pages; otherwise they follow the saved one.
  const linkLang = lang.explicit ? lang.locale : undefined;
  const indexPath = practiceTestsIndexPath(linkLang);
  const missing = isTranslatedPracticeLocale(lang.locale) && shown.locale !== lang.locale ? lang.locale : null;

  return (
    <div {...publicLocaleProps(shown.locale)}>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: t("breadcrumb.home"), url: absoluteUrl("/") },
            { name: t("breadcrumb.tests"), url: absoluteUrl(practiceCanonicalPath(null, shown.locale)) },
            { name: test.name, url },
          ]),
          webPageJsonLd({ name: test.title, description: test.metaDescription, url, inLanguage: shown.locale }),
        ]}
      />
      <PageHero
        eyebrow={t("test.eyebrow")}
        title={test.title}
        intro={<p>{test.summary}</p>}
        meta={
          <>
            <span>{t("test.count", { count: test.questions.length })}</span>
            <span>{t("test.suits", { suits: test.suits })}</span>
            <span>{t("test.free")}</span>
          </>
        }
        breadcrumbs={[{ label: t("breadcrumb.home"), href: "/" }, { label: t("breadcrumb.tests"), href: indexPath }, { label: test.name }]}
        after={locales.length > 1 ? <LanguageSwitch path={practiceTestPath(test.slug)} locale={shown.locale} locales={locales} label={t("language.label")} /> : null}
      />
      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 max-w-3xl space-y-6">
            {missing ? <PracticeLanguageMissing requested={missing} text={practiceTranslator(missing)("language.notAvailable", { language: PUBLIC_LOCALE_LABELS[missing].label })} /> : null}
            {shown.review && isTranslatedPracticeLocale(shown.locale) ? (
              <PracticeTranslationNote
                locale={shown.locale}
                checkedOn={shown.review.checkedOn}
                englishHref={practiceTestPath(test.slug, "en")}
                text={t("language.checked")}
                linkText={t("language.readEnglish")}
              />
            ) : null}
            <PracticeOnlyNote labels={practiceNoteLabels(t)} />
            <PracticeQuiz
              slug={test.slug}
              title={test.title}
              questions={test.questions}
              locale={shown.locale}
              labels={practiceQuizLabels(t, { title: test.title, shareUrl: url })}
              nextSteps={<PracticeNextSteps labels={practiceNextStepLabels(t)} />}
            />
          </div>
          <div>
            <LinkChips
              title={t("test.others")}
              links={PRACTICE_TESTS.filter((o) => o.slug !== test.slug).map((o) => ({ href: practiceTestPath(o.slug, linkLang), label: practiceTestIn(o, shown.locale).test.name }))}
              testId="practice-other-tests"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
