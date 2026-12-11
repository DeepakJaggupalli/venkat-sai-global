import type { Metadata } from "next";

import { JsonLd } from "@/components/public/json-ld";
import { LanguageSwitch } from "@/components/public/language-switch";
import { PageHero } from "@/components/public/page-hero";
import { PracticeLanguageMissing, PracticeTranslationNote } from "@/components/public/practice-tests/blocks";
import { PrepGuideBody, PrepReviewNote, type PrepGuideLinks } from "@/components/public/prep-guide/guide-body";
import { publicLocaleProps } from "@/components/public/public-locale";
import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { LinkChips } from "@/components/public/seo-landing/blocks";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { buildPageMetadata } from "@/components/public/server";
import { stockPhoto } from "@/content/stock-photos";
import type { PublicLocale } from "@/i18n/config";
import { absoluteUrl } from "@/lib/env";
import type { SearchParams } from "@/lib/http";
import { isTranslatedPracticeLocale, type PracticeLocale } from "@/modules/practice-tests/locales";
import { PREP_GUIDE_PATH, PREP_GUIDE_REVIEWED_ON, PREP_NEXT_LINKS, PREP_SECTIONS, prepGuidePath, prepLinkHref } from "@/modules/prep-guide/content";
import { prepLanguageMissing, resolvePrepLanguage } from "@/modules/prep-guide/i18n";
import { prepCanonicalPath, prepGuideIn, prepLanguageAlternates, prepPublishedLocales } from "@/modules/prep-guide/localise";
import { PREP_LINK_KEYS } from "@/modules/prep-guide/types";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { filterLinks, requireFeature } from "@/modules/settings/feature-gate";

type Props = { searchParams: Promise<SearchParams> };

/**
 * On paper only the guide prints: no site header or footer, breadcrumbs, language switch, side links, buttons or hero
 * photo; sections and question cards are not split across pages; official links print their address after the name.
 */
const PRINT_CSS = `@media print {
  @page { margin: 12mm; }
  :has(> #main-content) > :not(#main-content) { display: none !important; }
  #prepare nav[aria-label="Breadcrumb"], #prepare [data-testid="language-switch"], #prepare aside { display: none !important; }
  #prepare > section:first-of-type > div { display: block !important; padding: 0 !important; }
  #prepare > section:first-of-type > div > div + div { display: none !important; }
  #prepare h1 { font-size: 28px !important; }
  #prepare > section + section { padding: 12px 0 0 !important; background: none !important; }
  #prepare li, #prepare [data-prep-card] { break-inside: avoid; }
  #prepare h2, #prepare h3 { break-after: avoid; }
  #prepare a[href^="http"]::after { content: " (" attr(href) ")"; font-size: 10px; }
}`;

/** The guide in the visitor's language when that translation is published (checked and unchanged), else English. */
async function guideLanguage(searchParams: Props["searchParams"]) {
  const lang = await resolvePrepLanguage((await searchParams).lang);
  const shown = prepGuideIn(lang.locale);
  const locales: PracticeLocale[] = lang.enabled ? prepPublishedLocales() : ["en"];
  return { lang, shown, locales };
}

/**
 * Each linked page follows its own switch; the links carry ?lang= only when the visitor picked a language, and pass on
 * the language asked for (not the guide's), so an Odia or Arabic visitor keeps it on the pages that have it.
 */
async function guideLinks(lang: PublicLocale | undefined): Promise<PrepGuideLinks> {
  const allowed = await filterLinks(PREP_LINK_KEYS.map((key) => ({ key, href: prepLinkHref(key, lang) })));
  return Object.fromEntries(allowed.map((l) => [l.key, l.href]));
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { shown, locales } = await guideLanguage(searchParams);
  const metadata = buildPageMetadata({ title: shown.text.metaTitle, description: shown.text.metaDescription, path: prepCanonicalPath(shown.locale) });
  const languages = prepLanguageAlternates(locales, absoluteUrl);
  return languages ? { ...metadata, alternates: { ...metadata.alternates, languages } } : metadata;
}

/**
 * /prepare: the free, printable guide for workers before the employer's interview and a trade test at Venkat Sai.
 * English, or Hindi / Telugu once a native speaker's check is recorded (see src/modules/prep-guide/README.md).
 */
export default async function PreparePage({ searchParams }: Props) {
  await requireFeature("site.prep_guide");
  const { lang, shown, locales } = await guideLanguage(searchParams);
  const { text } = shown;
  const { labels } = text;
  const links = await guideLinks(lang.explicit ? lang.requested : undefined);
  const missing = isTranslatedPracticeLocale(lang.locale) && shown.locale !== lang.locale ? lang.locale : null;
  const url = absoluteUrl(prepCanonicalPath(shown.locale));
  const next = PREP_NEXT_LINKS.flatMap((key) => {
    const href = links[key];
    return href ? [{ href, label: labels.links[key] }] : [];
  });

  return (
    <div id="prepare" {...publicLocaleProps(shown.locale)}>
      <style>{PRINT_CSS}</style>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: labels.breadcrumbHome, url: absoluteUrl("/") },
            { name: labels.breadcrumb, url },
          ]),
          webPageJsonLd({ name: text.h1, description: text.metaDescription, url, reviewedOn: PREP_GUIDE_REVIEWED_ON, inLanguage: shown.locale }),
        ]}
      />
      <PageHero
        eyebrow={text.eyebrow}
        title={text.h1}
        intro={
          <>
            {text.intro.map((p, i) => (
              <p key={p} className={i ? "mt-3" : undefined}>
                {p}
              </p>
            ))}
          </>
        }
        breadcrumbs={[{ label: labels.breadcrumbHome, href: "/" }, { label: labels.breadcrumb }]}
        actions={
          <div className="flex flex-wrap gap-3 print:hidden">
            <PrintButton label={labels.print} />
            <WhatsAppButton message={labels.whatsappMessage} label={labels.whatsapp} />
          </div>
        }
        photo={stockPhoto("workshop")}
        after={locales.length > 1 ? <LanguageSwitch path={PREP_GUIDE_PATH} locale={shown.locale} locales={locales} label={labels.language} /> : null}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-8">
            {missing ? <PracticeLanguageMissing requested={missing} text={prepLanguageMissing(missing)} /> : null}
            {shown.review && isTranslatedPracticeLocale(shown.locale) ? (
              <PracticeTranslationNote locale={shown.locale} checkedOn={shown.review.checkedOn} englishHref={prepGuidePath("en")} text={labels.checked} linkText={labels.readEnglish} />
            ) : null}
            <PrepGuideBody text={text} layout={PREP_SECTIONS} links={links} />
            <PrepReviewNote text={labels.reviewNote} reviewedOn={PREP_GUIDE_REVIEWED_ON} locale={shown.locale} />
          </div>

          <aside className="order-first space-y-6 lg:sticky lg:top-24 lg:order-last lg:self-start">
            <nav aria-label={labels.onThisPage} className="rounded-3xl border border-border bg-white p-6" data-testid="prep-contents">
              <h2 className="font-heading text-lg font-semibold text-navy">{labels.onThisPage}</h2>
              <ol className="mt-3 space-y-1 text-sm">
                {PREP_SECTIONS.map((s) => (
                  <li key={s.id}>
                    <a href={`#prep-${s.id}`} className="inline-flex min-h-9 items-center font-medium text-teal-strong underline-offset-4 hover:underline">
                      {text.sections[s.id].heading}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
            <LinkChips title={labels.nextHeading} links={next} testId="prep-next-links" />
          </aside>
        </div>
      </section>
    </div>
  );
}
