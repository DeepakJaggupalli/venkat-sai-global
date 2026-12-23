import { CheckCircle2, CircleAlert, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { CvMakerForm } from "@/components/public/cv-maker/cv-maker-form";
import { JsonLd } from "@/components/public/json-ld";
import { LanguageSwitch } from "@/components/public/language-switch";
import { PageHero } from "@/components/public/page-hero";
import { publicLocaleProps } from "@/components/public/public-locale";
import { buildPageMetadata } from "@/components/public/server";
import { absoluteUrl } from "@/lib/env";
import { sp, type SearchParams } from "@/lib/http";
import { cvMakerLabels, getCvMakerT } from "@/modules/cv-maker/i18n";
import { emptyCvFormValues } from "@/modules/cv-maker/schemas";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { enabledFeatures, linkAllowed, requireFeature } from "@/modules/settings/feature-gate";
import { countryOptions, jobCategoryOptions } from "@/modules/taxonomy/queries";
import { canonicalToolsPath, getWorkerToolsT, toolsLanguageAlternates, WORKER_TOOLS_LOCALES } from "@/modules/worker-tools/i18n";
import { CV_MAKER_PATH, WORKER_TOOLS_PATH } from "@/modules/worker-tools/registry";

type Props = { searchParams: Promise<SearchParams> };

const LINK = "font-medium text-teal-strong underline-offset-4 hover:underline";
const REFERENCE = /^VSG-CV-\d{4,10}$/;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t, locale } = await getCvMakerT((await searchParams).lang);
  const metadata = buildPageMetadata({ title: t("meta.title"), description: t("meta.description"), path: canonicalToolsPath(CV_MAKER_PATH, locale) });
  return { ...metadata, alternates: { ...metadata.alternates, languages: toolsLanguageAlternates(CV_MAKER_PATH, absoluteUrl) } };
}

/**
 * /tools/cv-maker (site.cv_maker): free CV maker for workers. A short form in English, Hindi or Telugu (`?lang=`) makes
 * a printable PDF CV in the office layout (the paid resume service's renderer; the PDF is English). Nothing is stored.
 * Optional photo (cv_maker.photo). While site.cv_maker_send is on, the worker can tick consent and send the CV to the
 * office (Applicants and CVs, like the Send your CV form). Free, and never a condition for any job.
 */
export default async function CvMakerPage({ searchParams }: Props) {
  await requireFeature("site.cv_maker");
  const params = await searchParams;
  const [{ t, locale }, { t: toolsT }, on, statusOn] = await Promise.all([getCvMakerT(params.lang), getWorkerToolsT(params.lang), enabledFeatures(), linkAllowed("/status")]);
  const sendOn = on.has("site.cv_maker_send");
  const [trades, countries] = sendOn ? await Promise.all([jobCategoryOptions(), countryOptions()]) : [[], []];
  const url = absoluteUrl(canonicalToolsPath(CV_MAKER_PATH, locale));
  const hubOn = on.has("site.worker_tools");
  const hubHref = `${WORKER_TOOLS_PATH}?lang=${locale}`;
  const error = sp(params, "error");
  const sentRaw = sp(params, "sent");
  const sent = sentRaw ? (REFERENCE.test(sentRaw) ? sentRaw : "") : null;

  return (
    <div {...publicLocaleProps(locale)}>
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
        after={<LanguageSwitch path={CV_MAKER_PATH} locale={locale} locales={WORKER_TOOLS_LOCALES} label={toolsT("language.label")} />}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page max-w-4xl space-y-6">
          {error ? (
            <p role="alert" className="flex items-start gap-2 rounded-xl border border-border bg-danger-soft p-4 text-sm font-medium text-danger-strong">
              <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {t(error === "rate_limited" ? "error.rateLimited" : "page.errorInvalid")}
            </p>
          ) : null}
          {sent !== null ? (
            <p role="status" className="flex items-start gap-2 rounded-xl border border-border bg-success-soft p-4 text-sm font-medium text-success-strong">
              <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {sent ? t("send.sentText", { code: sent }) : t("send.sentTitle")}
            </p>
          ) : null}
          <CvMakerForm
            labels={cvMakerLabels(t)}
            initial={emptyCvFormValues()}
            pdfAction={`${CV_MAKER_PATH}/pdf?lang=${locale}`}
            photo={on.has("cv_maker.photo") ? { mode: "upload" } : null}
            send={sendOn ? { action: `${CV_MAKER_PATH}/send?lang=${locale}`, trades, countries, statusHref: statusOn ? "/status" : null, privacyHref: "/legal/privacy-policy" } : null}
          />
          <div className="grid gap-6 lg:grid-cols-2">
            <p className="flex items-start gap-2 rounded-3xl border border-border bg-white p-6 text-base font-medium text-foreground">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
              {toolsT("neverPay")}
            </p>
            {hubOn ? (
              <p className="rounded-3xl border border-border bg-white p-6 text-sm">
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
