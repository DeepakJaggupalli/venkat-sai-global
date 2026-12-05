import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { JsonLd } from "@/components/public/json-ld";
import { LanguageSwitch } from "@/components/public/language-switch";
import { PageHero } from "@/components/public/page-hero";
import { PracticeLanguageMissing, PracticeNextSteps, PracticeOnlyNote } from "@/components/public/practice-tests/blocks";
import { publicLocaleProps } from "@/components/public/public-locale";
import { buildPageMetadata } from "@/components/public/server";
import { stockPhoto } from "@/content/stock-photos";
import { PUBLIC_LOCALE_LABELS } from "@/i18n/config";
import { absoluteUrl } from "@/lib/env";
import type { SearchParams } from "@/lib/http";
import { PRACTICE_TESTS, PRACTICE_TESTS_PATH, practiceTestPath } from "@/modules/practice-tests/content";
import { practiceNextStepLabels, practiceNoteLabels, practiceTranslator, resolvePracticeLanguage } from "@/modules/practice-tests/i18n";
import { isTranslatedPracticeLocale, type PracticeLocale } from "@/modules/practice-tests/locales";
import { offeredLocales, practiceCanonicalPath, practiceLanguageAlternates, practiceTestIn } from "@/modules/practice-tests/localise";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";

type Props = { searchParams: Promise<SearchParams> };

/**
 * The page language: the visitor's practice language when at least one test is published in it, else English.
 * `offered` is English plus every language with a published test (the switch and the hreflang alternates).
 */
async function indexLanguage(searchParams: Props["searchParams"]) {
  const lang = await resolvePracticeLanguage((await searchParams).lang);
  const offered: PracticeLocale[] = lang.enabled ? offeredLocales() : ["en"];
  const pageLocale: PracticeLocale = offered.includes(lang.locale) ? lang.locale : "en";
  return { lang, offered, pageLocale, t: practiceTranslator(pageLocale) };
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { offered, pageLocale, t } = await indexLanguage(searchParams);
  const metadata = buildPageMetadata({ title: t("index.meta.title"), description: t("index.meta.description"), path: practiceCanonicalPath(null, pageLocale) });
  const languages = practiceLanguageAlternates(null, offered, absoluteUrl);
  return languages ? { ...metadata, alternates: { ...metadata.alternates, languages } } : metadata;
}

/** /practice-tests: every free practice test as a card (questions, who it suits), then the next steps. */
export default async function PracticeTestsPage({ searchParams }: Props) {
  await requireFeature("site.practice_tests");
  const [{ lang, offered, pageLocale, t }, canBook, canSendCv] = await Promise.all([indexLanguage(searchParams), featureOn("site.bookings"), featureOn("site.quick_apply")]);
  const url = absoluteUrl(practiceCanonicalPath(null, pageLocale));
  // A language picked on the page or in a link carries on to the tests; otherwise they follow the saved language.
  const linkLang = lang.explicit ? lang.locale : undefined;
  const missing = isTranslatedPracticeLocale(lang.locale) && pageLocale !== lang.locale ? lang.locale : null;

  return (
    <div {...publicLocaleProps(pageLocale)}>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: t("breadcrumb.home"), url: absoluteUrl("/") },
            { name: t("breadcrumb.tests"), url },
          ]),
          webPageJsonLd({ name: t("index.title"), description: t("index.meta.description"), url, inLanguage: pageLocale }),
        ]}
      />
      <PageHero
        eyebrow={t("index.eyebrow")}
        title={t("index.title")}
        intro={
          <>
            <p>{t("index.intro")}</p>
            <p className="mt-3">{t("index.privacy")}</p>
          </>
        }
        breadcrumbs={[{ label: t("breadcrumb.home"), href: "/" }, { label: t("breadcrumb.tests") }]}
        photo={stockPhoto("classroom")}
        after={offered.length > 1 ? <LanguageSwitch path={PRACTICE_TESTS_PATH} locale={pageLocale} locales={offered} label={t("language.label")} /> : null}
      />

      <section aria-labelledby="choose-test" className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page space-y-6">
          <h2 id="choose-test" className="font-heading text-2xl font-semibold text-navy">
            {t("index.choose")}
          </h2>
          {missing ? <PracticeLanguageMissing requested={missing} text={practiceTranslator(missing)("language.indexNotAvailable", { language: PUBLIC_LOCALE_LABELS[missing].label })} /> : null}
          <PracticeOnlyNote labels={practiceNoteLabels(t)} />
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="practice-test-list">
            {PRACTICE_TESTS.map((base) => {
              const shown = practiceTestIn(base, pageLocale);
              // A test not (yet) checked in the page language stays English: its text is marked as such.
              const contentLang = shown.locale !== pageLocale ? "en" : undefined;
              return (
                <li
                  key={base.slug}
                  className="relative flex flex-col rounded-3xl border border-border bg-white p-6 transition-colors hover:border-teal/50 hover:bg-teal-soft/40 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
                >
                  <h3 lang={contentLang} className="font-heading text-lg font-semibold text-navy">
                    {/* The link covers the whole card; its name stays the test title. */}
                    <Link href={practiceTestPath(base.slug, linkLang)} className="after:absolute after:inset-0 after:rounded-3xl focus-visible:outline-none">
                      {shown.test.title}
                    </Link>
                  </h3>
                  {contentLang ? (
                    <p className="mt-2 w-fit rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-foreground" data-testid="practice-english-only">
                      {t("language.englishOnly")}
                    </p>
                  ) : null}
                  <p lang={contentLang} className="mt-2 text-sm text-muted-foreground">
                    {shown.test.summary}
                  </p>
                  <dl className="mt-4 space-y-1 text-sm">
                    <div className="flex gap-1.5">
                      <dt className="font-medium text-foreground">{t("index.questions")}</dt>
                      <dd className="text-muted-foreground">{shown.test.questions.length}</dd>
                    </div>
                    <div className="flex gap-1.5">
                      <dt className="font-medium text-foreground">{t("index.suits")}</dt>
                      <dd lang={contentLang} className="text-muted-foreground">
                        {shown.test.suits}
                      </dd>
                    </div>
                  </dl>
                  <p aria-hidden="true" className="mt-auto inline-flex items-center gap-1 pt-5 text-sm font-semibold text-teal-strong">
                    {t("index.start")}
                    <ArrowRight className="size-4" />
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {canBook || canSendCv ? (
        <section aria-labelledby="practice-next" className="py-12 sm:py-16">
          <div className="container-page">
            <h2 id="practice-next" className="font-heading text-2xl font-semibold text-navy">
              {t("index.next")}
            </h2>
            <div className="mt-5 flex flex-wrap gap-3">
              <PracticeNextSteps labels={practiceNextStepLabels(t)} />
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
