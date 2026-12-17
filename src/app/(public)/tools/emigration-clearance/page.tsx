import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { intlLocale } from "@/components/jobs/labels";
import { JsonLd } from "@/components/public/json-ld";
import { LanguageSwitch } from "@/components/public/language-switch";
import { PageHero } from "@/components/public/page-hero";
import { publicLocaleProps } from "@/components/public/public-locale";
import { buildPageMetadata } from "@/components/public/server";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { EcrChecker } from "@/components/public/tools/ecr-checker";
import { absoluteUrl } from "@/lib/env";
import { formatDate } from "@/lib/format";
import type { SearchParams } from "@/lib/http";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { ECR_REVIEWED_ON } from "@/modules/worker-tools/ecr";
import { canonicalToolsPath, ecrCheckerLabels, ecrCountryOptions, getWorkerToolsT, toolsLanguageAlternates, WORKER_TOOLS_LOCALES } from "@/modules/worker-tools/i18n";
import { ECR_CHECKER_PATH, toolsPrintCss, WORKER_TOOLS_PATH } from "@/modules/worker-tools/registry";

type Props = { searchParams: Promise<SearchParams> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t, locale } = await getWorkerToolsT((await searchParams).lang);
  const metadata = buildPageMetadata({ title: t("ecr.meta.title"), description: t("ecr.meta.description"), path: canonicalToolsPath(ECR_CHECKER_PATH, locale) });
  return { ...metadata, alternates: { ...metadata.alternates, languages: toolsLanguageAlternates(ECR_CHECKER_PATH, absoluteUrl) } };
}

/**
 * /tools/emigration-clearance (site.ecr_checker): "Do I need emigration clearance (ECR)?" Three questions in the
 * browser, then what applies in plain words, each sentence with its official source (eMigrate, MEA). Nothing is sent
 * or stored. English, Hindi and Telugu (`?lang=`).
 */
export default async function EmigrationClearancePage({ searchParams }: Props) {
  await requireFeature("site.ecr_checker");
  const { t, locale } = await getWorkerToolsT((await searchParams).lang);
  const intl = intlLocale(locale);
  const hubOn = await featureOn("site.worker_tools");
  const url = absoluteUrl(canonicalToolsPath(ECR_CHECKER_PATH, locale));
  // Our own links keep the page language (?lang=), as on /check-my-offer.
  const hubHref = `${WORKER_TOOLS_PATH}?lang=${locale}`;
  const hubCrumb = hubOn ? [{ label: t("hub.breadcrumb"), href: hubHref }] : [];

  return (
    <div id="ecr-checker" {...publicLocaleProps(locale)}>
      <style>{toolsPrintCss("ecr-checker")}</style>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: t("breadcrumbHome"), url: absoluteUrl("/") },
            ...(hubOn ? [{ name: t("hub.breadcrumb"), url: absoluteUrl(canonicalToolsPath(WORKER_TOOLS_PATH, locale)) }] : []),
            { name: t("ecr.breadcrumb"), url },
          ]),
          webPageJsonLd({ name: t("ecr.title"), description: t("ecr.meta.description"), url, reviewedOn: ECR_REVIEWED_ON, inLanguage: locale }),
        ]}
      />
      <PageHero
        eyebrow={t("ecr.eyebrow")}
        title={t("ecr.title")}
        intro={
          <>
            <p>{t("ecr.intro")}</p>
            <p className="mt-3 font-medium text-foreground">{t("ecr.privacy")}</p>
          </>
        }
        breadcrumbs={[{ label: t("breadcrumbHome"), href: "/" }, ...hubCrumb, { label: t("ecr.breadcrumb") }]}
        actions={<PrintButton label={t("print")} />}
        after={<LanguageSwitch path={ECR_CHECKER_PATH} locale={locale} locales={WORKER_TOOLS_LOCALES} label={t("language.label")} />}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-6">
            <EcrChecker labels={ecrCheckerLabels(t)} countries={ecrCountryOptions(intl)} />
            <p className="text-sm text-muted-foreground" data-testid="ecr-review-note">
              {t("ecr.reviewNote", { date: formatDate(ECR_REVIEWED_ON, { locale: intl, timeZone: "UTC" }) })}
            </p>
          </div>
          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start" aria-label={t("ecr.asideLabel")}>
            <p className="flex items-start gap-2 rounded-3xl border border-border bg-white p-6 text-base font-medium text-foreground" data-testid="ecr-never-pay">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
              {t("neverPay")}
            </p>
            {hubOn ? (
              <p className="rounded-3xl border border-border bg-white p-6 text-sm" data-print="hide">
                <Link href={hubHref} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                  {t("allTools")}
                </Link>
              </p>
            ) : null}
          </aside>
        </div>
      </section>
    </div>
  );
}
