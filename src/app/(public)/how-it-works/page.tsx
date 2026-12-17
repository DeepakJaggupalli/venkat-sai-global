import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { CtaLink } from "@/components/public/cta-link";
import { JourneySteps } from "@/components/public/how-it-works/journey-steps";
import { JsonLd } from "@/components/public/json-ld";
import { LanguageSwitch } from "@/components/public/language-switch";
import { PageHero } from "@/components/public/page-hero";
import { publicLocaleProps } from "@/components/public/public-locale";
import { buildPageMetadata } from "@/components/public/server";
import { absoluteUrl } from "@/lib/env";
import type { SearchParams } from "@/lib/http";
import { getJourneyT, JOURNEY_LOCALES, journeyStepsLabels, journeyStepViews } from "@/modules/how-it-works/i18n";
import { HOW_IT_WORKS_PATH, journeyLinkHref } from "@/modules/how-it-works/steps";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { canonicalToolsPath, toolsLanguageAlternates } from "@/modules/worker-tools/i18n";

type Props = { searchParams: Promise<SearchParams> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t, locale } = await getJourneyT((await searchParams).lang);
  const metadata = buildPageMetadata({ title: t("page.meta.title"), description: t("page.meta.description"), path: canonicalToolsPath(HOW_IT_WORKS_PATH, locale) });
  return { ...metadata, alternates: { ...metadata.alternates, languages: toolsLanguageAlternates(HOW_IT_WORKS_PATH, absoluteUrl) } };
}

/**
 * /how-it-works (site.how_it_works): the seven steps from applying to support abroad, each with what to keep ready
 * and the pages that help at that step (a link shows only while its page is switched on). English, Hindi and Telugu
 * (`?lang=`). Plain WebPage structured data; the steps are general and promise no dates or results.
 */
export default async function HowItWorksPage({ searchParams }: Props) {
  await requireFeature("site.how_it_works");
  const [{ t, locale }, on] = await Promise.all([getJourneyT((await searchParams).lang), enabledFeatures()]);
  const steps = journeyStepViews(t, locale, on);
  const url = absoluteUrl(canonicalToolsPath(HOW_IT_WORKS_PATH, locale));
  const sendCv = on.has("site.quick_apply");

  return (
    <div {...publicLocaleProps(locale)}>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: t("page.breadcrumbHome"), url: absoluteUrl("/") },
            { name: t("page.breadcrumb"), url },
          ]),
          webPageJsonLd({ name: t("page.title"), description: t("page.meta.description"), url, inLanguage: locale }),
        ]}
      />
      <PageHero
        eyebrow={t("page.eyebrow")}
        title={t("page.title")}
        intro={<p>{t("page.intro")}</p>}
        breadcrumbs={[{ label: t("page.breadcrumbHome"), href: "/" }, { label: t("page.breadcrumb") }]}
        actions={
          sendCv ? (
            <CtaLink href="/send-cv" cta="journey_send_cv" location="how_it_works_hero" variant="primary" arrow className="min-h-12 px-6 text-[15px]">
              {t("page.sendCv")}
            </CtaLink>
          ) : null
        }
        after={<LanguageSwitch path={HOW_IT_WORKS_PATH} locale={locale} locales={JOURNEY_LOCALES} label={t("page.language")} />}
      />

      <section aria-labelledby="journey-steps-title" className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page">
          <div className="mx-auto max-w-4xl space-y-8">
            <h2 id="journey-steps-title" className="sr-only">
              {t("page.stepsHeading")}
            </h2>
            <div className="flex items-start gap-3 rounded-3xl border border-border bg-white p-6" data-testid="journey-never-pay">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
              <div className="space-y-2">
                <p className="text-base font-semibold text-foreground">{t("page.neverPay.title")}</p>
                <p className="text-[15px] text-muted-foreground">{t("page.neverPay.text")}</p>
                <Link
                  href={journeyLinkHref({ id: "safe_recruitment", href: "/safe-recruitment", lang: true }, locale)}
                  className="inline-flex min-h-11 items-center text-[15px] font-semibold text-teal-strong underline-offset-4 hover:underline"
                >
                  {t("page.neverPay.link")}
                </Link>
              </div>
            </div>
            <JourneySteps steps={steps} variant="full" labels={journeyStepsLabels(t)} />
            <p className="text-sm text-muted-foreground">{t("page.note")}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
