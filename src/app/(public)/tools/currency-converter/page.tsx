import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { intlLocale } from "@/components/jobs/labels";
import { JsonLd } from "@/components/public/json-ld";
import { LanguageSwitch } from "@/components/public/language-switch";
import { PageHero } from "@/components/public/page-hero";
import { publicLocaleProps } from "@/components/public/public-locale";
import { buildPageMetadata } from "@/components/public/server";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { CurrencyConverter } from "@/components/public/tools/currency-converter";
import { absoluteUrl } from "@/lib/env";
import type { SearchParams } from "@/lib/http";
import { getPublicRates } from "@/modules/offer-check/rates";
import { isRateOld, OFFER_CHECK_PATH } from "@/modules/offer-check/rules";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { canonicalToolsPath, currencyConverterLabels, getWorkerToolsT, toolsLanguageAlternates, WORKER_TOOLS_LOCALES } from "@/modules/worker-tools/i18n";
import { CURRENCY_CONVERTER_PATH, toolsPrintCss, WORKER_TOOLS_PATH } from "@/modules/worker-tools/registry";

type Props = { searchParams: Promise<SearchParams> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t, locale } = await getWorkerToolsT((await searchParams).lang);
  const metadata = buildPageMetadata({ title: t("currency.meta.title"), description: t("currency.meta.description"), path: canonicalToolsPath(CURRENCY_CONVERTER_PATH, locale) });
  return { ...metadata, alternates: { ...metadata.alternates, languages: toolsLanguageAlternates(CURRENCY_CONVERTER_PATH, absoluteUrl) } };
}

/**
 * /tools/currency-converter (site.currency_converter): one Gulf currency amount as an approximate rupee figure at the
 * exchange rates our office types on /admin/offer-check (never fetched or invented). Not found while no rate is set.
 * Works in the browser only; nothing is stored. English, Hindi and Telugu (`?lang=`).
 */
export default async function CurrencyConverterPage({ searchParams }: Props) {
  await requireFeature("site.currency_converter");
  const [{ t, locale }, rates, on] = await Promise.all([getWorkerToolsT((await searchParams).lang), getPublicRates(), enabledFeatures()]);
  const now = new Date();
  const [first, ...rest] = rates.map((r) => ({ ...r, old: isRateOld(r.setAt, now) }));
  if (!first) notFound();
  const intl = intlLocale(locale);
  const url = absoluteUrl(canonicalToolsPath(CURRENCY_CONVERTER_PATH, locale));
  const hubHref = `${WORKER_TOOLS_PATH}?lang=${locale}`;
  const hubOn = on.has("site.worker_tools");
  const offerOn = on.has("site.offer_check");

  return (
    <div id="currency-converter" {...publicLocaleProps(locale)}>
      <style>{toolsPrintCss("currency-converter")}</style>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: t("breadcrumbHome"), url: absoluteUrl("/") },
            ...(hubOn ? [{ name: t("hub.breadcrumb"), url: absoluteUrl(canonicalToolsPath(WORKER_TOOLS_PATH, locale)) }] : []),
            { name: t("currency.breadcrumb"), url },
          ]),
          webPageJsonLd({ name: t("currency.title"), description: t("currency.meta.description"), url, inLanguage: locale }),
        ]}
      />
      <PageHero
        eyebrow={t("currency.eyebrow")}
        title={t("currency.title")}
        intro={
          <>
            <p>{t("currency.intro")}</p>
            <p className="mt-3 font-medium text-foreground">{t("currency.privacy")}</p>
          </>
        }
        breadcrumbs={[{ label: t("breadcrumbHome"), href: "/" }, ...(hubOn ? [{ label: t("hub.breadcrumb"), href: hubHref }] : []), { label: t("currency.breadcrumb") }]}
        actions={<PrintButton label={t("print")} />}
        after={<LanguageSwitch path={CURRENCY_CONVERTER_PATH} locale={locale} locales={WORKER_TOOLS_LOCALES} label={t("language.label")} />}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0">
            <CurrencyConverter rates={[first, ...rest]} labels={currencyConverterLabels(t)} intlLocale={intl} />
          </div>
          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start" aria-label={t("currency.asideLabel")}>
            <p className="flex items-start gap-2 rounded-3xl border border-border bg-white p-6 text-base font-medium text-foreground" data-testid="currency-never-pay">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
              {t("neverPay")}
            </p>
            {offerOn || hubOn ? (
              <ul className="space-y-2 rounded-3xl border border-border bg-white p-6 text-sm" data-print="hide">
                {offerOn ? (
                  <li>
                    <Link href={`${OFFER_CHECK_PATH}?lang=${locale}`} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                      {t("currency.offerCheck")}
                    </Link>
                  </li>
                ) : null}
                {hubOn ? (
                  <li>
                    <Link href={hubHref} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                      {t("allTools")}
                    </Link>
                  </li>
                ) : null}
              </ul>
            ) : null}
          </aside>
        </div>
      </section>
    </div>
  );
}
