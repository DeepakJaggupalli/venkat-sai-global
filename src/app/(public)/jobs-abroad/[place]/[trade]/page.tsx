import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";

import { JsonLd } from "@/components/public/json-ld";
import { PageHero } from "@/components/public/page-hero";
import { GuideSections, LandingActions, LinkChips, OpeningsBlock, ReviewNote } from "@/components/public/seo-landing/blocks";
import { buildPageMetadata, linkCheck } from "@/components/public/server";
import { stockPhoto } from "@/content/stock-photos";
import { absoluteUrl } from "@/lib/env";
import { loadOpenings } from "@/modules/seo-landing/openings";
import { cityBySlug, comboPath, COUNTRIES, countryBySlug, countryPath, GULF_SLUGS, JOBS_ABROAD_PATH, tradeBySlug, tradePath, tradesOf } from "@/modules/seo-landing/registry";
import { breadcrumbJsonLd, openingsJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import type { CountryContent, TradeContent } from "@/modules/seo-landing/types";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { TradeBadge } from "@/components/brand/trade-icons/trade-badge";

type Props = { params: Promise<{ place: string; trade: string }> };

function titleFor(trade: TradeContent, country: CountryContent): string {
  const long = `${trade.name} jobs in ${country.name} for Indians`;
  return long.length <= 50 ? long : `${trade.name} jobs in ${country.name}`;
}

function resolve(place: string, tradeSlug: string): { country: CountryContent; trade: TradeContent } | null {
  const country = countryBySlug(place);
  const trade = tradeBySlug(tradeSlug);
  return country && trade ? { country, trade } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { place, trade: tradeSlug } = await params;
  const found = resolve(place, tradeSlug);
  if (!found) return { title: "Jobs abroad" };
  const { country, trade } = found;
  const openings = await loadOpenings({ countryCode: country.countryCode, categorySlugs: trade.categorySlugs, posterKeywords: trade.posterKeywords });
  return buildPageMetadata({
    title: titleFor(trade, country),
    description: `${trade.name} jobs in ${country.name} for Indian workers: current openings, how hiring works from India and what employers ask for. Applying through Venkat Sai is free.`.slice(0, 158),
    path: comboPath(country.slug, trade.slug),
    // Only worth a search result while there are openings; the page still works (and is followed) without them.
    noindex: openings.total === 0,
  });
}

/** "<Trade> jobs in <country>": openings for that trade in that country, then short trade and country guides. */
export default async function CountryTradePage({ params }: Props) {
  await requireFeature("site.landing_pages");
  const linkOn = await linkCheck();
  const icons = await featureOn("site.trade_icons");
  const { place, trade: tradeSlug } = await params;
  // A city with a trade goes to its country's trade page (openings are listed per country).
  const city = cityBySlug(place);
  if (city && tradeBySlug(tradeSlug)) permanentRedirect(comboPath(city.countrySlug, tradeSlug));
  const found = resolve(place, tradeSlug);
  if (!found) notFound();
  const { country, trade } = found;
  const openings = await loadOpenings({ countryCode: country.countryCode, categorySlugs: trade.categorySlugs, posterKeywords: trade.posterKeywords });
  const url = absoluteUrl(comboPath(country.slug, trade.slug));
  const h1 = `${trade.name} jobs in ${country.name} for Indian workers`;
  const crumbs = [
    { name: "Home", url: absoluteUrl("/") },
    { name: "Jobs abroad", url: absoluteUrl(JOBS_ABROAD_PATH) },
    { name: `Jobs in ${country.name}`, url: absoluteUrl(countryPath(country.slug)) },
    { name: `${trade.name} jobs`, url },
  ];
  const openingUrls = [...openings.posters.filter((p) => linkOn(p.href)).map((p) => absoluteUrl(p.href)), ...(linkOn("/jobs") ? openings.jobs : []).map((j) => absoluteUrl(`/jobs/${j.slug}`))];
  const otherCountries = COUNTRIES.filter((c) => c.slug !== country.slug && (GULF_SLUGS.has(c.slug) || !GULF_SLUGS.has(country.slug)));
  const firstTrade = trade.sections[0];
  const firstCountry = country.sections[0];

  return (
    <>
      <JsonLd
        data={[
          breadcrumbJsonLd(crumbs),
          webPageJsonLd({ name: h1, description: `${trade.name} jobs in ${country.name} for Indian workers.`, url, about: country.fullName }),
          ...[openingsJsonLd(`${trade.name} jobs in ${country.name}`, openingUrls)].filter((x): x is Record<string, unknown> => x !== null),
        ]}
      />
      <PageHero
        eyebrow={`Jobs in ${country.name}`}
        title={h1}
        intro={
          <>
            <p>{trade.intro[0]}</p>
            <p className="mt-3">
              Below are the {trade.plural} openings in {country.name} that Venkat Sai is recruiting for now. Applying is free: we never charge candidates a placement fee.
            </p>
          </>
        }
        breadcrumbs={[
          { label: "Home", href: "/" },
          { label: "Jobs abroad", href: JOBS_ABROAD_PATH },
          { label: country.name, href: countryPath(country.slug) },
          { label: trade.name },
        ]}
        meta={icons ? <TradeBadge trade={trade} /> : undefined}
        actions={<LandingActions whatsappMessage={`Hello Venkat Sai, I am a ${trade.name.toLowerCase()} looking for a job in ${country.name}.`} />}
        photo={stockPhoto(country.slug === "qatar" ? "doha" : "workshop")}
      />
      <OpeningsBlock
        heading={`${trade.name} openings in ${country.name}`}
        openings={openings}
        emptyTitle={`No ${trade.plural} openings in ${country.name} right now`}
        emptyText={`Send your CV once with your trade as ${trade.name.toLowerCase()} and we will contact you on WhatsApp when a matching job in ${country.name} comes in.`}
      />
      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-12">
            <GuideSections sections={[firstTrade, firstCountry].filter((s): s is NonNullable<typeof s> => Boolean(s))} />
            <ReviewNote reviewedOn={country.reviewedOn < trade.reviewedOn ? country.reviewedOn : trade.reviewedOn} />
          </div>
          <aside className="space-y-6" aria-label="Related pages">
            <LinkChips title="Read more" links={[{ href: countryPath(country.slug), label: `Working in ${country.name}: full guide` }, { href: tradePath(trade.slug), label: `${trade.name} jobs in all countries` }]} />
            <LinkChips title={`Other trades in ${country.name}`} links={tradesOf(country).filter((t) => t.slug !== trade.slug).map((t) => ({ href: comboPath(country.slug, t.slug), label: `${t.name} jobs` }))} />
            <LinkChips title={`${trade.name} jobs in other countries`} links={otherCountries.map((c) => ({ href: comboPath(c.slug, trade.slug), label: `${trade.name} jobs in ${c.name}` }))} />
          </aside>
        </div>
      </section>
    </>
  );
}
