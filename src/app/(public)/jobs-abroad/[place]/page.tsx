import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/public/json-ld";
import { PageHero } from "@/components/public/page-hero";
import { FaqBlock, GuideSections, KeyFactsBlock, LandingActions, LinkChips, OfficialLinks, OpeningsBlock, ReviewNote } from "@/components/public/seo-landing/blocks";
import { buildPageMetadata, linkCheck } from "@/components/public/server";
import { WorkerStoriesSection } from "@/components/worker-stories/stories-section";
import { stockPhoto } from "@/content/stock-photos";
import { absoluteUrl } from "@/lib/env";
import { loadOpenings } from "@/modules/seo-landing/openings";
import { citiesOf, comboPath, COUNTRIES, countryPath, GULF_SLUGS, JOBS_ABROAD_PATH, placeBySlug, tradesOf } from "@/modules/seo-landing/registry";
import { breadcrumbJsonLd, faqJsonLd, openingsJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { featureOn, filterLinks, requireFeature } from "@/modules/settings/feature-gate";
import { CountryPracticalGuide } from "@/components/public/country-guide/practical-guide";
import type { SearchParams } from "@/lib/http";

type Props = { params: Promise<{ place: string }>; searchParams: Promise<SearchParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { place } = await params;
  const found = placeBySlug(place);
  if (!found) return { title: "Jobs abroad" };
  const page = found.city ?? found.country;
  return buildPageMetadata({ title: page.title, description: page.metaDescription, path: countryPath(page.slug) });
}

/**
 * "Jobs in <country>" or "Jobs in <city>" for Indian workers: live openings first (requirement posters and jobs for the
 * country), then the sourced guide (how hiring works, documents, rights, help), key facts, official links, the same
 * country by trade, other cities and countries.
 */
export default async function PlacePage({ params, searchParams }: Props) {
  await requireFeature("site.landing_pages");
  const linkOn = await linkCheck();
  const { place } = await params;
  const found = placeBySlug(place);
  if (!found) notFound();
  const { country, city } = found;
  const page = city ?? country;
  const openings = await loadOpenings({ countryCode: country.countryCode });
  const url = absoluteUrl(countryPath(page.slug));
  const crumbs = [
    { name: "Home", url: absoluteUrl("/") },
    { name: "Jobs abroad", url: absoluteUrl(JOBS_ABROAD_PATH) },
    { name: `Jobs in ${country.name}`, url: absoluteUrl(countryPath(country.slug)) },
    ...(city ? [{ name: `Jobs in ${city.name}`, url }] : []),
  ];
  const openingUrls = [...openings.posters.filter((p) => linkOn(p.href)).map((p) => absoluteUrl(p.href)), ...(linkOn("/jobs") ? openings.jobs : []).map((j) => absoluteUrl(`/jobs/${j.slug}`))];
  const otherCountries = COUNTRIES.filter((c) => c.slug !== country.slug && (GULF_SLUGS.has(c.slug) || !GULF_SLUGS.has(country.slug)));
  const cities = citiesOf(country).filter((c) => c.slug !== city?.slug);
  const placeName = city?.name ?? country.name;

  return (
    <>
      <JsonLd
        data={[
          breadcrumbJsonLd(crumbs),
          webPageJsonLd({ name: page.h1, description: page.metaDescription, url, reviewedOn: page.reviewedOn, about: city ? `${city.name}, ${country.fullName}` : country.fullName }),
          ...[faqJsonLd(page.faqs), openingsJsonLd(`Current openings in ${placeName}`, openingUrls)].filter((x): x is Record<string, unknown> => x !== null),
        ]}
      />
      <PageHero
        eyebrow={city ? `Jobs in ${country.name}` : "Jobs abroad"}
        title={page.h1}
        intro={
          <>
            {page.intro.map((p, i) => (
              <p key={i} className={i ? "mt-3" : undefined}>
                {p}
              </p>
            ))}
          </>
        }
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Jobs abroad", href: JOBS_ABROAD_PATH },
          ...(city ? [{ label: country.name, href: countryPath(country.slug) }, { label: city.name }] : [{ label: country.name }]),
        ]}
        actions={<LandingActions whatsappMessage={`Hello Venkat Sai, I am looking for a job in ${placeName}.`} />}
        photo={stockPhoto(country.slug === "qatar" ? "doha" : "overseas")}
      />
      <OpeningsBlock
        heading={`Current openings in ${country.name}`}
        intro={city ? `Openings anywhere in ${country.name}, including ${city.name}. Each opening says where the work is.` : "Requirements and jobs listed by Venkat Sai right now. Applying is free."}
        openings={openings}
        emptyTitle={`No openings in ${country.name} listed right now`}
        emptyText={`New requirements come in often. Send your CV once and we will contact you on WhatsApp when a job in ${country.name} matches your trade.`}
      />
      {city ? null : <WorkerStoriesSection placement={{ kind: "country", code: country.countryCode }} heading={`Workers in ${country.name}, in their own words`} />}
      {!city && GULF_SLUGS.has(country.slug) && (await featureOn("site.country_guides")) ? <CountryPracticalGuide country={country} lang={(await searchParams).lang} /> : null}
      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-12">
            <GuideSections sections={page.sections} />
            <FaqBlock faqs={page.faqs} />
            <ReviewNote reviewedOn={page.reviewedOn} />
          </div>
          <aside className="space-y-6" aria-label={`More about jobs in ${placeName}`}>
            {city ? null : <KeyFactsBlock facts={country.keyFacts} title={`${country.name}: key facts`} />}
            <OfficialLinks links={city ? city.officialLinks : country.officialLinks} />
            {city && GULF_SLUGS.has(country.slug) && (await featureOn("site.country_guides")) ? <LinkChips title="Practical guide" links={[{ href: `${countryPath(country.slug)}#practical-guide`, label: `Practical guide for ${country.name}` }]} testId="landing-country-guide" /> : null}
            {GULF_SLUGS.has(country.slug) ? (
              <LinkChips title="Before you travel" links={await filterLinks([{ href: "/before-you-fly", label: "Before you fly: checklist" }, { href: "/arabic-for-work", label: "Arabic for work: phrasebook" }])} testId="landing-before-you-fly" />
            ) : null}
            <LinkChips title={`Jobs in ${country.name} by trade`} links={tradesOf(country).map((t) => ({ href: comboPath(country.slug, t.slug), label: `${t.name} jobs in ${country.name}` }))} testId="landing-trade-links" />
            {cities.length ? <LinkChips title={city ? `Other cities in ${country.name}` : `Cities in ${country.name}`} links={[...(city ? [{ href: countryPath(country.slug), label: `All of ${country.name}` }] : []), ...cities.map((c) => ({ href: countryPath(c.slug), label: `Jobs in ${c.name}` }))]} /> : null}
            <LinkChips title="Other countries" links={otherCountries.map((c) => ({ href: countryPath(c.slug), label: `Jobs in ${c.name}` }))} />
          </aside>
        </div>
      </section>
    </>
  );
}
