import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { intlLocale } from "@/components/jobs/labels";
import { JsonLd } from "@/components/public/json-ld";
import { LanguageSwitch } from "@/components/public/language-switch";
import { PageHero } from "@/components/public/page-hero";
import { CompareOffers } from "@/components/public/offer-compare/compare-offers";
import { publicLocaleProps } from "@/components/public/public-locale";
import { buildPageMetadata } from "@/components/public/server";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { absoluteUrl } from "@/lib/env";
import type { SearchParams } from "@/lib/http";
import { getPublicRates } from "@/modules/offer-check/rates";
import { isRateOld, OFFER_CHECK_PATH, offerCheckHref } from "@/modules/offer-check/rules";
import { compareOffersLabels, getWorkerCompareT } from "@/modules/offer-compare/i18n";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { enabledFeatures, linkAllowed, requireFeature } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";
import { canonicalToolsPath, getWorkerToolsT, toolsLanguageAlternates, WORKER_TOOLS_LOCALES } from "@/modules/worker-tools/i18n";
import { COMPARE_OFFERS_PATH, toolsPrintCss, WORKER_TOOLS_PATH } from "@/modules/worker-tools/registry";

type Props = { searchParams: Promise<SearchParams> };

const LINK = "font-medium text-teal-strong underline-offset-4 hover:underline";

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t, locale } = await getWorkerCompareT((await searchParams).lang);
  const metadata = buildPageMetadata({ title: t("meta.title"), description: t("meta.description"), path: canonicalToolsPath(COMPARE_OFFERS_PATH, locale) });
  return { ...metadata, alternates: { ...metadata.alternates, languages: toolsLanguageAlternates(COMPARE_OFFERS_PATH, absoluteUrl) } };
}

/**
 * /tools/compare-offers (site.compare_offers): two job offers side by side, each in its own Gulf currency, worked out
 * with the offer checker's money rules. Rupee estimates per offer only while site.compare_offers_rupees is on and our
 * office has set a rate (never fetched or invented). Works in the browser only; nothing is stored or sent. Each offer
 * links to the offer checker (the "is this offer genuine" step) while site.offer_check is on. English, Hindi and
 * Telugu (`?lang=`).
 */
export default async function CompareOffersPage({ searchParams }: Props) {
  await requireFeature("site.compare_offers");
  const lang = (await searchParams).lang;
  const [{ t, locale }, { t: toolsT }, on, checkOn, countries, allRates] = await Promise.all([
    getWorkerCompareT(lang),
    getWorkerToolsT(lang),
    enabledFeatures(),
    linkAllowed(OFFER_CHECK_PATH),
    countryOptions(),
    getPublicRates(),
  ]);
  const rupeesOn = on.has("site.compare_offers_rupees");
  const now = new Date();
  const rates = rupeesOn ? allRates.map((r) => ({ ...r, old: isRateOld(r.setAt, now) })) : [];
  const labels = await compareOffersLabels(t, locale);
  const url = absoluteUrl(canonicalToolsPath(COMPARE_OFFERS_PATH, locale));
  const hubHref = `${WORKER_TOOLS_PATH}?lang=${locale}`;
  const hubOn = on.has("site.worker_tools");
  const checkHref = checkOn ? offerCheckHref(locale) : null;

  return (
    <div id="compare-offers-page" {...publicLocaleProps(locale)}>
      <style>{toolsPrintCss("compare-offers-page")}</style>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: toolsT("breadcrumbHome"), url: absoluteUrl("/") },
            ...(hubOn ? [{ name: toolsT("hub.breadcrumb"), url: absoluteUrl(canonicalToolsPath(WORKER_TOOLS_PATH, locale)) }] : []),
            { name: t("page.breadcrumb"), url },
          ]),
          webPageJsonLd({ name: t("page.title"), description: t("meta.description"), url, inLanguage: locale }),
        ]}
      />
      <PageHero
        eyebrow={t("page.eyebrow")}
        title={t("page.title")}
        intro={
          <>
            <p>{t("page.intro")}</p>
            <p className="mt-3 font-medium text-foreground">{t("page.privacy")}</p>
          </>
        }
        breadcrumbs={[{ label: toolsT("breadcrumbHome"), href: "/" }, ...(hubOn ? [{ label: toolsT("hub.breadcrumb"), href: hubHref }] : []), { label: t("page.breadcrumb") }]}
        actions={<PrintButton label={toolsT("print")} />}
        after={<LanguageSwitch path={COMPARE_OFFERS_PATH} locale={locale} locales={WORKER_TOOLS_LOCALES} label={toolsT("language.label")} />}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page space-y-8">
          <CompareOffers labels={labels} countries={countries} rates={rates} checkHref={checkHref} intlLocale={intlLocale(locale)} />
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-3 rounded-3xl border border-border bg-white p-6" data-testid="compare-never-pay">
              <p className="flex items-start gap-2 text-base font-medium text-foreground">
                <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
                {toolsT("neverPay")}
              </p>
              {checkHref ? (
                <p className="text-sm" data-print="hide">
                  <Link href={checkHref} className={LINK}>
                    {t("page.checkerLink")}
                  </Link>
                </p>
              ) : null}
            </div>
            {hubOn ? (
              <p className="rounded-3xl border border-border bg-white p-6 text-sm" data-print="hide">
                <Link href={hubHref} className={LINK}>
                  {toolsT("allTools")}
                </Link>
              </p>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
