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
import { SavingsPlanner } from "@/components/public/worker-money/savings-planner";
import { absoluteUrl } from "@/lib/env";
import type { SearchParams } from "@/lib/http";
import { getPublicRates } from "@/modules/offer-check/rates";
import { isRateOld } from "@/modules/offer-check/rules";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { enabledFeatures, linkAllowed, requireFeature } from "@/modules/settings/feature-gate";
import { getWorkerMoneyT, savingsPlannerLabels } from "@/modules/worker-money/i18n";
import { canonicalToolsPath, getWorkerToolsT, toolsLanguageAlternates, WORKER_TOOLS_LOCALES } from "@/modules/worker-tools/i18n";
import { CURRENCY_CONVERTER_PATH, SAVINGS_PLANNER_PATH, toolsPrintCss, WORKER_TOOLS_PATH } from "@/modules/worker-tools/registry";

type Props = { searchParams: Promise<SearchParams> };

const SAFE_RECRUITMENT_PATH = "/safe-recruitment";
const LINK = "font-medium text-teal-strong underline-offset-4 hover:underline";

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t, locale } = await getWorkerMoneyT((await searchParams).lang);
  const metadata = buildPageMetadata({ title: t("meta.savings.title"), description: t("meta.savings.description"), path: canonicalToolsPath(SAVINGS_PLANNER_PATH, locale) });
  return { ...metadata, alternates: { ...metadata.alternates, languages: toolsLanguageAlternates(SAVINGS_PLANNER_PATH, absoluteUrl) } };
}

/**
 * /tools/savings-planner (site.savings_planner): a Gulf salary, monthly costs, money sent home and a goal give the
 * saving per month and the months to the goal, in the one chosen currency. Rupee figures are "about" at the exchange
 * rates our office types on /admin/offer-check (never fetched or invented); with no rate set, the planner works in
 * the Gulf currency only. Works in the browser only; nothing is stored. English, Hindi and Telugu (`?lang=`).
 */
export default async function SavingsPlannerPage({ searchParams }: Props) {
  await requireFeature("site.savings_planner");
  const lang = (await searchParams).lang;
  const [{ t, locale }, { t: toolsT }, rates, on, safeOn] = await Promise.all([getWorkerMoneyT(lang), getWorkerToolsT(lang), getPublicRates(), enabledFeatures(), linkAllowed(SAFE_RECRUITMENT_PATH)]);
  const now = new Date();
  const plannerRates = rates.map((r) => ({ ...r, old: isRateOld(r.setAt, now) }));
  const url = absoluteUrl(canonicalToolsPath(SAVINGS_PLANNER_PATH, locale));
  const hubHref = `${WORKER_TOOLS_PATH}?lang=${locale}`;
  const hubOn = on.has("site.worker_tools");
  const converterOn = on.has("site.currency_converter") && rates.length > 0;

  return (
    <div id="savings-planner-page" {...publicLocaleProps(locale)}>
      <style>{toolsPrintCss("savings-planner-page")}</style>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: toolsT("breadcrumbHome"), url: absoluteUrl("/") },
            ...(hubOn ? [{ name: toolsT("hub.breadcrumb"), url: absoluteUrl(canonicalToolsPath(WORKER_TOOLS_PATH, locale)) }] : []),
            { name: t("savings.breadcrumb"), url },
          ]),
          webPageJsonLd({ name: t("savings.title"), description: t("meta.savings.description"), url, inLanguage: locale }),
        ]}
      />
      <PageHero
        eyebrow={t("savings.eyebrow")}
        title={t("savings.title")}
        intro={
          <>
            <p>{t("savings.intro")}</p>
            <p className="mt-3 font-medium text-foreground">{t("savings.privacy")}</p>
          </>
        }
        breadcrumbs={[{ label: toolsT("breadcrumbHome"), href: "/" }, ...(hubOn ? [{ label: toolsT("hub.breadcrumb"), href: hubHref }] : []), { label: t("savings.breadcrumb") }]}
        actions={<PrintButton label={toolsT("print")} />}
        after={<LanguageSwitch path={SAVINGS_PLANNER_PATH} locale={locale} locales={WORKER_TOOLS_LOCALES} label={toolsT("language.label")} />}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0">
            <SavingsPlanner rates={plannerRates} labels={savingsPlannerLabels(t)} intlLocale={intlLocale(locale)} />
          </div>
          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start" aria-label={t("savings.asideLabel")}>
            <div className="space-y-3 rounded-3xl border border-border bg-white p-6" data-testid="savings-never-pay">
              <p className="flex items-start gap-2 text-base font-medium text-foreground">
                <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
                {toolsT("neverPay")}
              </p>
              <p className="text-sm text-muted-foreground">{t("savings.noFeeLine")}</p>
              {safeOn ? (
                <p className="text-sm" data-print="hide">
                  <Link href={`${SAFE_RECRUITMENT_PATH}?lang=${locale}`} className={LINK}>
                    {t("savings.safeLink")}
                  </Link>
                </p>
              ) : null}
            </div>
            {converterOn || hubOn ? (
              <ul className="space-y-2 rounded-3xl border border-border bg-white p-6 text-sm" data-print="hide">
                {converterOn ? (
                  <li>
                    <Link href={`${CURRENCY_CONVERTER_PATH}?lang=${locale}`} className={LINK}>
                      {t("savings.converterLink")}
                    </Link>
                  </li>
                ) : null}
                {hubOn ? (
                  <li>
                    <Link href={hubHref} className={LINK}>
                      {toolsT("allTools")}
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
