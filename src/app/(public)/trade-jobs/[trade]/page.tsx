import { CalendarCheck2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/public/json-ld";
import { PageHero } from "@/components/public/page-hero";
import { TradePracticeTests } from "@/components/public/practice-tests/blocks";
import { PrepGuideLink } from "@/components/public/prep-guide/prep-guide-link";
import { FaqBlock, GuideSections, KeyFactsBlock, LandingActions, LinkChips, OpeningsBlock, ReviewNote } from "@/components/public/seo-landing/blocks";
import { buildPageMetadata, linkCheck } from "@/components/public/server";
import { IfFeature } from "@/components/shared/if-feature";
import { WorkerStoriesSection } from "@/components/worker-stories/stories-section";
import { stockPhoto } from "@/content/stock-photos";
import { absoluteUrl } from "@/lib/env";
import { loadOpenings } from "@/modules/seo-landing/openings";
import { comboPath, COUNTRIES, tradeBySlug, tradePath, TRADE_JOBS_PATH, TRADES } from "@/modules/seo-landing/registry";
import { breadcrumbJsonLd, faqJsonLd, openingsJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { TradeBadge } from "@/components/brand/trade-icons/trade-badge";

type Props = { params: Promise<{ trade: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { trade: slug } = await params;
  const trade = tradeBySlug(slug);
  if (!trade) return { title: "Trade jobs abroad" };
  return buildPageMetadata({ title: trade.title, description: trade.metaDescription, path: tradePath(trade.slug) });
}

/** "<Trade> jobs abroad": openings for the trade in every country, the trade guide, tests and certificates, FAQs. */
export default async function TradePage({ params }: Props) {
  await requireFeature("site.landing_pages");
  const linkOn = await linkCheck();
  const icons = await featureOn("site.trade_icons");
  const { trade: slug } = await params;
  const trade = tradeBySlug(slug);
  if (!trade) notFound();
  const openings = await loadOpenings({ categorySlugs: trade.categorySlugs, posterKeywords: trade.posterKeywords });
  const url = absoluteUrl(tradePath(trade.slug));
  const crumbs = [
    { name: "Home", url: absoluteUrl("/") },
    { name: "Trade jobs abroad", url: absoluteUrl(TRADE_JOBS_PATH) },
    { name: `${trade.name} jobs`, url },
  ];
  const openingUrls = [...openings.posters.filter((p) => linkOn(p.href)).map((p) => absoluteUrl(p.href)), ...(linkOn("/jobs") ? openings.jobs : []).map((j) => absoluteUrl(`/jobs/${j.slug}`))];

  return (
    <>
      <JsonLd
        data={[
          breadcrumbJsonLd(crumbs),
          webPageJsonLd({ name: trade.h1, description: trade.metaDescription, url, reviewedOn: trade.reviewedOn }),
          ...[faqJsonLd(trade.faqs), openingsJsonLd(`${trade.name} jobs abroad`, openingUrls)].filter((x): x is Record<string, unknown> => x !== null),
        ]}
      />
      <PageHero
        eyebrow="Trade jobs abroad"
        title={trade.h1}
        intro={
          <>
            {trade.intro.map((p, i) => (
              <p key={i} className={i ? "mt-3" : undefined}>
                {p}
              </p>
            ))}
          </>
        }
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Trade jobs abroad", href: TRADE_JOBS_PATH }, { label: trade.name }]}
        meta={icons ? <TradeBadge trade={trade} /> : undefined}
        actions={<LandingActions whatsappMessage={`Hello Venkat Sai, I am a ${trade.name.toLowerCase()} looking for a job abroad.`} />}
        photo={stockPhoto("workshop")}
      />
      <OpeningsBlock
        heading={`${trade.name} openings abroad`}
        intro="Requirements and jobs for this trade, in every country we recruit for."
        openings={openings}
        emptyTitle={`No ${trade.plural} openings listed right now`}
        emptyText={`Send your CV once with your trade as ${trade.name.toLowerCase()} and we will contact you on WhatsApp when a matching job comes in.`}
      />
      <WorkerStoriesSection placement={{ kind: "trade", slug: trade.slug }} heading={`${trade.name} workers in their own words`} />
      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-12">
            <GuideSections sections={trade.sections} />
            <FaqBlock faqs={trade.faqs} />
            <ReviewNote reviewedOn={trade.reviewedOn} />
          </div>
          <aside className="space-y-6" aria-label={`More about ${trade.plural} jobs`}>
            {trade.testedAtVenkatSai ? (
              <IfFeature feature="site.bookings">
                <div className="rounded-3xl border border-teal/40 bg-teal-soft p-6" data-testid="landing-trade-test">
                  <p className="font-heading text-lg font-semibold text-navy">Take your trade test in Visakhapatnam</p>
                  <p className="mt-2 text-sm text-foreground/80">Book a seat for a trade test at our Autonagar centre before you apply.</p>
                  <Link href="/book" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-foreground px-5 text-sm font-semibold text-white hover:bg-[#26262b]">
                    <CalendarCheck2 aria-hidden="true" className="size-4" />
                    Book a trade test
                  </Link>
                </div>
              </IfFeature>
            ) : null}
            <TradePracticeTests tradeSlug={trade.slug} />
            <PrepGuideLink variant="box" />
            {trade.commonTests?.length ? <KeyFactsBlock facts={trade.commonTests} title="Tests and certificates employers ask for" /> : null}
            <LinkChips title={`${trade.name} jobs by country`} links={COUNTRIES.map((c) => ({ href: comboPath(c.slug, trade.slug), label: `${trade.name} jobs in ${c.name}` }))} testId="landing-country-links" />
            <LinkChips title="Other trades" links={TRADES.filter((t) => t.slug !== trade.slug).map((t) => ({ href: tradePath(t.slug), label: `${t.name} jobs` }))} />
          </aside>
        </div>
      </section>
    </>
  );
}
