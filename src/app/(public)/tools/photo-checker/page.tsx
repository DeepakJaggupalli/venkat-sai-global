import { ExternalLink, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { intlLocale } from "@/components/jobs/labels";
import { JsonLd } from "@/components/public/json-ld";
import { LanguageSwitch } from "@/components/public/language-switch";
import { PageHero } from "@/components/public/page-hero";
import { publicLocaleProps } from "@/components/public/public-locale";
import { buildPageMetadata } from "@/components/public/server";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { PhotoChecker } from "@/components/public/worker-money/photo-checker";
import { absoluteUrl } from "@/lib/env";
import type { SearchParams } from "@/lib/http";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { getPhotoLimits, getWorkerMoneyT, photoCheckerLabels } from "@/modules/worker-money/i18n";
import { PHOTO_OFFICIAL_LINKS, type PhotoOfficialLink } from "@/modules/worker-money/sources";
import { canonicalToolsPath, getWorkerToolsT, toolsLanguageAlternates, WORKER_TOOLS_LOCALES } from "@/modules/worker-tools/i18n";
import { PHOTO_CHECKER_PATH, toolsPrintCss, WORKER_TOOLS_PATH } from "@/modules/worker-tools/registry";

type Props = { searchParams: Promise<SearchParams> };

const LINK = "font-medium text-teal-strong underline-offset-4 hover:underline";

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t, locale } = await getWorkerMoneyT((await searchParams).lang);
  const metadata = buildPageMetadata({ title: t("meta.photo.title"), description: t("meta.photo.description"), path: canonicalToolsPath(PHOTO_CHECKER_PATH, locale) });
  return { ...metadata, alternates: { ...metadata.alternates, languages: toolsLanguageAlternates(PHOTO_CHECKER_PATH, absoluteUrl) } };
}

/**
 * /tools/photo-checker (site.photo_checker): checks a passport photo (and, while site.photo_checker_scans is on, a
 * document scan) for file type, pixel size, file size and orientation against our office's own guidance
 * (photo_check.* settings). The file is read in the browser only: nothing is uploaded, stored or sent. Official
 * portals state their own photo rules; the page links them and states none of them. English, Hindi and Telugu.
 */
export default async function PhotoCheckerPage({ searchParams }: Props) {
  await requireFeature("site.photo_checker");
  const lang = (await searchParams).lang;
  const [{ t, locale }, { t: toolsT }, limits, on] = await Promise.all([getWorkerMoneyT(lang), getWorkerToolsT(lang), getPhotoLimits(), enabledFeatures()]);
  const url = absoluteUrl(canonicalToolsPath(PHOTO_CHECKER_PATH, locale));
  const hubHref = `${WORKER_TOOLS_PATH}?lang=${locale}`;
  const hubOn = on.has("site.worker_tools");
  const official = Object.entries(PHOTO_OFFICIAL_LINKS) as [PhotoOfficialLink, string][];

  return (
    <div id="photo-checker-page" {...publicLocaleProps(locale)}>
      <style>{toolsPrintCss("photo-checker-page")}</style>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: toolsT("breadcrumbHome"), url: absoluteUrl("/") },
            ...(hubOn ? [{ name: toolsT("hub.breadcrumb"), url: absoluteUrl(canonicalToolsPath(WORKER_TOOLS_PATH, locale)) }] : []),
            { name: t("photo.breadcrumb"), url },
          ]),
          webPageJsonLd({ name: t("photo.title"), description: t("meta.photo.description"), url, inLanguage: locale }),
        ]}
      />
      <PageHero
        eyebrow={t("photo.eyebrow")}
        title={t("photo.title")}
        intro={
          <>
            <p>{t("photo.intro")}</p>
            <p className="mt-3 font-medium text-foreground">{t("photo.privacy")}</p>
          </>
        }
        breadcrumbs={[{ label: toolsT("breadcrumbHome"), href: "/" }, ...(hubOn ? [{ label: toolsT("hub.breadcrumb"), href: hubHref }] : []), { label: t("photo.breadcrumb") }]}
        actions={<PrintButton label={toolsT("print")} />}
        after={<LanguageSwitch path={PHOTO_CHECKER_PATH} locale={locale} locales={WORKER_TOOLS_LOCALES} label={toolsT("language.label")} />}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0">
            <PhotoChecker limits={limits} scansOn={on.has("site.photo_checker_scans")} labels={photoCheckerLabels(t)} intlLocale={intlLocale(locale)} />
          </div>
          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start" aria-label={t("photo.asideLabel")}>
            <section aria-labelledby="photo-official-title" className="space-y-3 rounded-3xl border border-border bg-white p-6" data-testid="photo-official">
              <h2 id="photo-official-title" className="font-heading text-base font-semibold text-foreground">
                {t("photo.officialTitle")}
              </h2>
              <p className="text-sm text-muted-foreground">{t("photo.officialText")}</p>
              <ul className="space-y-2 text-sm">
                {official.map(([key, href]) => (
                  <li key={key}>
                    <a href={href} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 ${LINK}`}>
                      {t(`photo.official.${key}`)}
                      <ExternalLink aria-hidden="true" className="size-3.5" />
                      <span className="sr-only">{toolsT("external")}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
            <p className="flex items-start gap-2 rounded-3xl border border-border bg-white p-6 text-base font-medium text-foreground" data-testid="photo-never-pay">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
              {toolsT("neverPay")}
            </p>
            {hubOn ? (
              <p className="rounded-3xl border border-border bg-white p-6 text-sm" data-print="hide">
                <Link href={hubHref} className={LINK}>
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
