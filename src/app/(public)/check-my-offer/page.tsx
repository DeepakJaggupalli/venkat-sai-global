import { ExternalLink, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { intlLocale } from "@/components/jobs/labels";
import { JsonLd } from "@/components/public/json-ld";
import { LanguageSwitch } from "@/components/public/language-switch";
import { OfferChecker } from "@/components/public/offer-check/offer-checker";
import { PageHero } from "@/components/public/page-hero";
import { publicLocaleProps } from "@/components/public/public-locale";
import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { buildPageMetadata } from "@/components/public/server";
import { absoluteUrl } from "@/lib/env";
import { formatDate } from "@/lib/format";
import type { SearchParams } from "@/lib/http";
import { getCurrentUser } from "@/modules/identity/session";
import { canonicalOfferCheckPath, checkerLabels, getOfferCheckT, OFFER_CHECK_LOCALES } from "@/modules/offer-check/i18n";
import { getPublicRates, offerCheckKeepDays } from "@/modules/offer-check/rates";
import { isOfficialLink, isRateOld, OFFER_CHECK_PATH, OFFER_CHECK_REVIEWED_ON, OFFER_LINK_KEYS, offerLinkHref } from "@/modules/offer-check/rules";
import type { OfferLink, OfferLinkKey } from "@/modules/offer-check/types";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { filterLinks, requireFeature } from "@/modules/settings/feature-gate";

type Props = { searchParams: Promise<SearchParams> };

/**
 * On paper: no site header or footer, breadcrumbs, language switch, side links, buttons or send form. Each question
 * prints with only the answer the worker chose (pill colours do not print), cards are not split across pages, and
 * official links print their address after the name.
 */
const PRINT_CSS = `@media print {
  @page { margin: 12mm; }
  :has(> #main-content) > :not(#main-content) { display: none !important; }
  #check-my-offer nav[aria-label="Breadcrumb"], #check-my-offer [data-testid="language-switch"], #check-my-offer aside, #check-my-offer #offer-send, #check-my-offer [data-testid="print-page"], #check-my-offer [data-testid="whatsapp-button"] { display: none !important; }
  #check-my-offer > section { padding: 12px 0 0 !important; background: none !important; }
  #check-my-offer fieldset label:not(:has(input:checked)) { display: none !important; }
  #check-my-offer fieldset label:has(input:checked) { background: none !important; color: #000 !important; border: 2px solid #000 !important; font-weight: 700; }
  #check-my-offer fieldset, #check-my-offer li { break-inside: avoid; }
  #check-my-offer h2, #check-my-offer h3 { break-after: avoid; }
  #check-my-offer a[href^="http"]::after { content: " (" attr(href) ")"; font-size: 10px; }
}`;

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t, locale } = await getOfferCheckT((await searchParams).lang);
  const metadata = buildPageMetadata({ title: t("meta.title"), description: t("meta.description"), path: canonicalOfferCheckPath(locale) });
  const languages = Object.fromEntries(OFFER_CHECK_LOCALES.map((code) => [code, absoluteUrl(canonicalOfferCheckPath(code))]));
  return { ...metadata, alternates: { ...metadata.alternates, languages: { ...languages, "x-default": absoluteUrl(OFFER_CHECK_PATH) } } };
}

/**
 * /check-my-offer (site.offer_check): a worker goes through what a Gulf job offer should state and the warning signs,
 * all checked in the browser, works out the monthly take-home pay at the rates our office set, and may send the
 * answers to our office or share them on WhatsApp. English, Hindi and Telugu (`?lang=`).
 */
export default async function CheckMyOfferPage({ searchParams }: Props) {
  await requireFeature("site.offer_check");
  const { t, locale } = await getOfferCheckT((await searchParams).lang);
  const intl = intlLocale(locale);
  const [rates, keepDays, user, allowed] = await Promise.all([
    getPublicRates(),
    offerCheckKeepDays(),
    getCurrentUser(),
    filterLinks(OFFER_LINK_KEYS.map((key) => ({ key, href: offerLinkHref(key, locale) }))),
  ]);
  const now = new Date();
  const links: Partial<Record<OfferLinkKey, OfferLink>> = Object.fromEntries(allowed.map((l) => [l.key, { href: l.href, label: t(`link.${l.key}`), external: isOfficialLink(l.key) }]));
  const ownLinks = allowed.filter((l) => !isOfficialLink(l.key));
  const officialLinks = allowed.filter((l) => isOfficialLink(l.key));
  const url = absoluteUrl(canonicalOfferCheckPath(locale));

  return (
    <div id="check-my-offer" {...publicLocaleProps(locale)}>
      <style>{PRINT_CSS}</style>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: t("breadcrumbHome"), url: absoluteUrl("/") },
            { name: t("breadcrumb"), url },
          ]),
          webPageJsonLd({ name: t("hero.title"), description: t("meta.description"), url, reviewedOn: OFFER_CHECK_REVIEWED_ON, inLanguage: locale }),
        ]}
      />
      <PageHero
        eyebrow={t("hero.eyebrow")}
        title={t("hero.title")}
        intro={
          <>
            <p>{t("hero.intro")}</p>
            <p className="mt-3 font-medium text-foreground">{t("hero.privacy")}</p>
          </>
        }
        breadcrumbs={[{ label: t("breadcrumbHome"), href: "/" }, { label: t("breadcrumb") }]}
        actions={
          <div className="flex flex-wrap gap-3 print:hidden">
            <PrintButton label={t("print")} />
            <WhatsAppButton message={t("whatsapp.message")} label={t("whatsapp.label")} />
          </div>
        }
        after={<LanguageSwitch path={OFFER_CHECK_PATH} locale={locale} locales={OFFER_CHECK_LOCALES} label={t("language.label")} />}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-8">
            <OfferChecker
              labels={checkerLabels(t, { keepDays })}
              links={links}
              rates={rates.map((r) => ({ ...r, old: isRateOld(r.setAt, now) }))}
              locale={locale}
              intlLocale={intl}
              signedIn={Boolean(user)}
            />
            <p className="text-sm text-muted-foreground" data-testid="offer-review-note">
              {t("reviewNote", { date: formatDate(OFFER_CHECK_REVIEWED_ON, { locale: intl, timeZone: "UTC" }) })}
            </p>
          </div>

          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start" aria-label={t("aside.title")}>
            <p className="flex items-start gap-2 rounded-3xl border border-border bg-white p-6 text-base font-medium text-foreground">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
              {t("hero.free")}
            </p>
            <nav aria-labelledby="offer-help-title" className="space-y-3 rounded-3xl border border-border bg-white p-6" data-testid="offer-help-links">
              <h2 id="offer-help-title" className="font-heading text-lg font-semibold text-navy">
                {t("aside.title")}
              </h2>
              <ul className="space-y-2 text-sm">
                {ownLinks.map((l) => (
                  <li key={l.key}>
                    <Link href={l.href} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                      {t(`link.${l.key}`)}
                    </Link>
                  </li>
                ))}
              </ul>
              <h3 className="pt-2 text-sm font-semibold text-foreground">{t("aside.official")}</h3>
              <ul className="space-y-2 text-sm">
                {officialLinks.map((l) => (
                  <li key={l.key}>
                    <a href={l.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-teal-strong underline-offset-4 hover:underline">
                      {t(`link.${l.key}`)}
                      <ExternalLink aria-hidden="true" className="size-3.5" />
                      <span className="sr-only"> {t("link.external")}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </aside>
        </div>
      </section>
    </div>
  );
}
