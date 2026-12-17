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
import { TimeConverter } from "@/components/public/time-converter/time-converter";
import { absoluteUrl } from "@/lib/env";
import type { SearchParams } from "@/lib/http";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { getSettings } from "@/modules/settings";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { getTimeConverterT, timeConverterLabels, timeCountryOptions } from "@/modules/time-converter/i18n";
import { canonicalToolsPath, getWorkerToolsT, toolsLanguageAlternates, WORKER_TOOLS_LOCALES } from "@/modules/worker-tools/i18n";
import { TIME_CONVERTER_PATH, toolsPrintCss, WORKER_TOOLS_PATH } from "@/modules/worker-tools/registry";

type Props = { searchParams: Promise<SearchParams> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t, locale } = await getTimeConverterT((await searchParams).lang);
  const metadata = buildPageMetadata({ title: t("meta.title"), description: t("meta.description"), path: canonicalToolsPath(TIME_CONVERTER_PATH, locale) });
  return { ...metadata, alternates: { ...metadata.alternates, languages: toolsLanguageAlternates(TIME_CONVERTER_PATH, absoluteUrl) } };
}

/**
 * /tools/time-converter (site.time_converter): the time now in India and each Gulf country, a time converter and good
 * times to call family (family waking hours from the time_tool.* settings, India time). Works in the browser only;
 * nothing is stored. English, Hindi and Telugu (`?lang=`).
 */
export default async function TimeConverterPage({ searchParams }: Props) {
  await requireFeature("site.time_converter");
  const lang = (await searchParams).lang;
  const [{ t, locale }, { t: toolsT }, hubOn, hours] = await Promise.all([
    getTimeConverterT(lang),
    getWorkerToolsT(lang),
    featureOn("site.worker_tools"),
    getSettings(["time_tool.call_from_hour", "time_tool.call_until_hour"]),
  ]);
  const now = new Date();
  const intl = intlLocale(locale);
  const [first, ...rest] = timeCountryOptions(intl);
  if (!first) notFound();
  const url = absoluteUrl(canonicalToolsPath(TIME_CONVERTER_PATH, locale));
  const hubHref = `${WORKER_TOOLS_PATH}?lang=${locale}`;

  return (
    <div id="time-converter-page" {...publicLocaleProps(locale)}>
      <style>{toolsPrintCss("time-converter-page")}</style>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: toolsT("breadcrumbHome"), url: absoluteUrl("/") },
            ...(hubOn ? [{ name: toolsT("hub.breadcrumb"), url: absoluteUrl(canonicalToolsPath(WORKER_TOOLS_PATH, locale)) }] : []),
            { name: t("breadcrumb"), url },
          ]),
          webPageJsonLd({ name: t("title"), description: t("meta.description"), url, inLanguage: locale }),
        ]}
      />
      <PageHero
        eyebrow={t("eyebrow")}
        title={t("title")}
        intro={
          <>
            <p>{t("intro")}</p>
            <p className="mt-3 font-medium text-foreground">{t("privacy")}</p>
          </>
        }
        breadcrumbs={[{ label: toolsT("breadcrumbHome"), href: "/" }, ...(hubOn ? [{ label: toolsT("hub.breadcrumb"), href: hubHref }] : []), { label: t("breadcrumb") }]}
        actions={<PrintButton label={toolsT("print")} />}
        after={<LanguageSwitch path={TIME_CONVERTER_PATH} locale={locale} locales={WORKER_TOOLS_LOCALES} label={toolsT("language.label")} />}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0">
            <TimeConverter
              countries={[first, ...rest]}
              labels={timeConverterLabels(t)}
              intlLocale={intl}
              initialNow={now.getTime()}
              familyFromHour={hours["time_tool.call_from_hour"]}
              familyUntilHour={hours["time_tool.call_until_hour"]}
            />
          </div>
          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start" aria-label={t("asideLabel")}>
            <p className="flex items-start gap-2 rounded-3xl border border-border bg-white p-6 text-base font-medium text-foreground" data-testid="time-never-pay">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
              {toolsT("neverPay")}
            </p>
            {hubOn ? (
              <p className="rounded-3xl border border-border bg-white p-6 text-sm" data-print="hide">
                <Link href={hubHref} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                  {toolsT("allTools")}
                </Link>
              </p>
            ) : null}
          </aside>
        </div>
      </section>
    </div>
  );
}
