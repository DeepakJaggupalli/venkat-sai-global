import { ShieldCheck, Smartphone, WifiOff } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { JsonLd } from "@/components/public/json-ld";
import { InstallAppButton } from "@/components/public/install-app-button";
import { LanguageSwitch } from "@/components/public/language-switch";
import { PageHero } from "@/components/public/page-hero";
import { publicLocaleProps } from "@/components/public/public-locale";
import { buildPageMetadata } from "@/components/public/server";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { absoluteUrl } from "@/lib/env";
import type { SearchParams } from "@/lib/http";
import { getWorkerOfflineT, WORKER_OFFLINE_LOCALES } from "@/modules/pwa/i18n";
import { offlineLinks, offlinePagesFor } from "@/modules/pwa/queries";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { canonicalToolsPath, getWorkerToolsT, toolsLanguageAlternates } from "@/modules/worker-tools/i18n";
import { APP_PAGE_PATH, toolsPrintCss, WORKER_TOOLS_PATH } from "@/modules/worker-tools/registry";

type Props = { searchParams: Promise<SearchParams> };

const STEPS = { android: ["step1", "step2", "step3", "step4"], iphone: ["step1", "step2", "step3", "step4"] } as const;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t, locale } = await getWorkerOfflineT((await searchParams).lang);
  const metadata = buildPageMetadata({ title: t("app.meta.title"), description: t("app.meta.description"), path: canonicalToolsPath(APP_PAGE_PATH, locale) });
  return { ...metadata, alternates: { ...metadata.alternates, languages: toolsLanguageAlternates(APP_PAGE_PATH, absoluteUrl) } };
}

/**
 * /app (site.app_page): how to put the website on the phone's home screen (Android Chrome, iPhone Safari), the install
 * button where the browser offers one (site.install_app), and what can be saved to use without internet (only while
 * site.offline_tools is on). English, Hindi and Telugu (`?lang=`).
 */
export default async function AppPage({ searchParams }: Props) {
  await requireFeature("site.app_page");
  const lang = (await searchParams).lang;
  const [{ t, locale }, { t: toolsT }, on] = await Promise.all([getWorkerOfflineT(lang), getWorkerToolsT(lang), enabledFeatures()]);
  const offline = on.has("site.offline_tools") ? offlineLinks((await offlinePagesFor(locale)).filter((p) => p.id !== "offline" && p.id !== "app" && p.id !== "practice_test"), locale, toolsT, t) : [];
  const hubOn = on.has("site.worker_tools");
  const hubHref = `${WORKER_TOOLS_PATH}?lang=${locale}`;
  const url = absoluteUrl(canonicalToolsPath(APP_PAGE_PATH, locale));

  return (
    <div id="app-page" {...publicLocaleProps(locale)}>
      <style>{toolsPrintCss("app-page")}</style>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: toolsT("breadcrumbHome"), url: absoluteUrl("/") },
            { name: t("app.breadcrumb"), url },
          ]),
          webPageJsonLd({ name: t("app.title"), description: t("app.meta.description"), url, inLanguage: locale }),
        ]}
      />
      <PageHero
        eyebrow={t("app.eyebrow")}
        title={t("app.title")}
        intro={<p>{t("app.intro")}</p>}
        breadcrumbs={[{ label: toolsT("breadcrumbHome"), href: "/" }, { label: t("app.breadcrumb") }]}
        actions={<PrintButton label={toolsT("print")} />}
        after={<LanguageSwitch path={APP_PAGE_PATH} locale={locale} locales={WORKER_OFFLINE_LOCALES} label={t("language.label")} />}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page space-y-10">
          {on.has("site.install_app") ? (
            <section aria-labelledby="app-install" className="space-y-3 rounded-3xl border border-border bg-white p-6" data-print="hide">
              <h2 id="app-install" className="font-heading text-2xl font-semibold text-foreground">
                {t("app.install.title")}
              </h2>
              <p className="text-base text-muted-foreground">{t("app.install.text")}</p>
              <InstallAppButton labels={{ install: t("install.button"), iosTip: t("install.iosTip") }} />
            </section>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-2">
            {(Object.keys(STEPS) as (keyof typeof STEPS)[]).map((device) => (
              <section key={device} aria-labelledby={`app-${device}`} className="space-y-4 rounded-3xl border border-border bg-white p-6" data-testid={`app-steps-${device}`}>
                <h2 id={`app-${device}`} className="flex items-center gap-2 font-heading text-xl font-semibold text-foreground">
                  <Smartphone aria-hidden="true" className="size-5 shrink-0 text-teal-strong" />
                  {t(`app.${device}.title`)}
                </h2>
                <ol className="list-decimal space-y-2 pl-6 text-base leading-7 text-foreground">
                  {STEPS[device].map((step) => (
                    <li key={step}>{t(`app.${device}.${step}`)}</li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
          <p className="text-base text-muted-foreground">{t("app.remove")}</p>

          {offline.length ? (
            <section aria-labelledby="app-offline" className="space-y-4 rounded-3xl border border-border bg-white p-6" data-testid="app-offline">
              <h2 id="app-offline" className="flex items-center gap-2 font-heading text-2xl font-semibold text-foreground">
                <WifiOff aria-hidden="true" className="size-5 shrink-0 text-teal-strong" />
                {t("app.offline.title")}
              </h2>
              <p className="text-base text-muted-foreground">{t("app.offline.text")}</p>
              <ul className="list-disc space-y-1 pl-6 text-base text-foreground">
                {offline.map((page) => (
                  <li key={page.path}>{page.title}</li>
                ))}
              </ul>
              <p className="text-base text-muted-foreground">{t("app.offline.note")}</p>
              <p className="text-base text-muted-foreground">{t("app.privacy")}</p>
            </section>
          ) : null}

          <p className="flex items-start gap-2 rounded-3xl border border-border bg-white p-6 text-base font-medium text-foreground" data-testid="app-never-pay">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
            {toolsT("neverPay")}
          </p>
          {hubOn ? (
            <p data-print="hide">
              <Link href={hubHref} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                {toolsT("allTools")}
              </Link>
            </p>
          ) : null}
        </div>
      </section>
    </div>
  );
}
