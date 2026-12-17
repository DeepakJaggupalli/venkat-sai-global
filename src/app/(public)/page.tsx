import { Megaphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { CtaBand } from "@/components/public/blocks";
import { resolveContact } from "@/components/public/contact-links";
import { AudienceCards, type AudienceKey } from "@/components/public/home/audiences";
import { ContactBand } from "@/components/public/home/bands";
import { AboutTeaser, IndustriesSection, NewsSection, SuccessStoriesSection } from "@/components/public/home/content-sections";
import { HomeFaqSection } from "@/components/public/home/faq";
import { FeaturedServicesSection } from "@/components/public/home/featured-services";
import { HomeHero, usableHeroCta, withoutSendCv, withoutSwitchedOff, type HeroCta } from "@/components/public/home/hero";
import { EmployerBand, HowItWorksSection, TrainingTeaser } from "@/components/public/home/journey";
import { HomeJourneySection, isJourneyLocale } from "@/components/public/how-it-works/home-journey-section";
import { ManpowerSection } from "@/components/public/home/manpower";
import { DestinationMarquees } from "@/components/public/home/marquees";
import { MetricsSection } from "@/components/public/home/metrics";
import { OpportunitiesSection } from "@/components/public/home/opportunities";
import { PathFinderSection } from "@/components/public/home/path-finder-section";
import { resolveHomepageSections, type ResolvedSection } from "@/components/public/home/sections";
import { JsonLd } from "@/components/public/json-ld";
import { linkCheckFor } from "@/components/public/link-check";
import { buildLocalBusinessJsonLd } from "@/components/public/local-business";
import { getMarketingT } from "@/components/public/marketing-locale";
import { PreviewRibbon } from "@/components/public/preview-ribbon";
import { publicLocaleProps } from "@/components/public/public-locale";
import { loadPosterPage } from "@/components/public/requirements/data";
import { RequirementsSection } from "@/components/public/requirements/latest-requirements";
import { RevealScope } from "@/components/public/reveal";
import type { SectionTone } from "@/components/public/section";
import { WorkerReviewsSection } from "@/components/public/worker-reviews";
import { buildPageMetadata, previewTokenFrom, settle } from "@/components/public/server";
import { getHomepageBanners, getSiteSettings } from "@/components/public/site-data";
import { sanitizeHref } from "@/components/layout/public-nav";
import { BRAND, DEFAULT_SEO } from "@/config/site";
import { absoluteUrl } from "@/lib/env";
import type { SearchParams } from "@/lib/http";
import type { CmsCollection } from "@/db/schema";
import { CONTACT } from "@/config/contact";
import type { FeatureKey } from "@/config/features";
import { getPublicMetrics, getPublishedEntries, getSingleton, getSingletonData } from "@/modules/content/queries";
import type { AssetMap, PublishedEntry, ReferenceMap } from "@/modules/content/types";
import { listFeaturedJobs, searchJobs } from "@/modules/jobs/queries";
import { parseJobSearchParams } from "@/modules/jobs/schemas";
import { siteVerificationMetadata } from "@/modules/seo-landing/verification";
import { listCountries } from "@/modules/taxonomy/queries";
import { listPublicCourses } from "@/modules/training/queries";
import { getSetting } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";
import { countPublicWorkerReviews } from "@/modules/worker-reviews/queries";
import { arrangeHomeBlocks, getSiteLook } from "@/modules/site-look/queries";

type Props = { searchParams: Promise<SearchParams> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const preview = previewTokenFrom(await searchParams);
  const detail = await settle("homepage.meta", () => getSingleton("homepage", { preview }), null);
  // Google Search Console and Bing ownership tags (pasted on /admin/seo) go on the homepage, the page they check.
  const verification = await settle("homepage.verification", () => siteVerificationMetadata(), {});
  return {
    ...buildPageMetadata({
      title: DEFAULT_SEO.title,
      description: DEFAULT_SEO.description,
      path: "/",
      seo: detail?.entry.seo,
      assets: detail?.assets,
      noindex: detail?.preview,
      absoluteTitle: true,
    }),
    ...verification,
  };
}

function referenced<K extends CmsCollection>(references: ReferenceMap | undefined, ids: readonly string[] | null | undefined, collection: K): PublishedEntry<K>[] {
  if (!references || !ids?.length) return [];
  const out: PublishedEntry<K>[] = [];
  for (const id of ids) {
    const entry = references[id];
    if (entry && entry.collection === collection) out.push(entry as unknown as PublishedEntry<K>);
  }
  return out;
}

const EMPTY_PAGE = { items: [], assets: {} as AssetMap, references: {} as ReferenceMap, total: 0, page: 1, pageSize: 0, pageCount: 0 };

/**
 * CMS homepage sections that also follow a switch (Settings, Modules): the section's content pages, or the public
 * figures. Content > Homepage still decides the order and visibility of everything that is on.
 */
const SECTION_SWITCHES: Partial<Record<ResolvedSection["key"], FeatureKey>> = {
  metrics: "site.public_metrics",
  services: "content.services",
  industries: "content.industries",
  global_reach: "content.destinations",
  news: "content.news",
  success_stories: "content.success_stories",
  partners: "site.partners_page",
  institutions: "site.institutions_page",
};

/** How many requirement posters and worker reviews the homepage lists (Settings, Website: 3 to 12, default 6). */
function clampCount(value: number): number {
  return Math.min(12, Math.max(3, Math.round(Number.isFinite(value) ? value : 6)));
}

export default async function HomePage({ searchParams }: Props) {
  const sp = await searchParams;
  const preview = previewTokenFrom(sp);
  // Designed copy follows the visitor's language (?lang= → saved preference → English); CMS text stays as written.
  const t = await getMarketingT(sp.lang);
  const detail = await settle("homepage", () => getSingleton("homepage", { preview }), null);
  const home = detail?.entry.data ?? null;
  // Sections of switched-off features (Settings, Modules) are not shown or loaded, and no link leads to a switched-off page.
  const [on, requirementsCount, reviewsCount] = await Promise.all([enabledFeatures(), getSetting("site.home_requirements_count"), getSetting("site.home_reviews_count")]);
  const linkOn = linkCheckFor(on);
  const newLook = on.has("site.new_look");
  // Homepage order and hidden blocks (Content, Website look); null while site.home_layout is off = the order below.
  const { homeLayout } = await getSiteLook();
  const sections = resolveHomepageSections(home?.sections).filter((s) => {
    const key = SECTION_SWITCHES[s.key];
    return !key || on.has(key);
  });
  const has = (key: ResolvedSection["key"]) => sections.some((s) => s.key === key);

  const featuredServices = referenced(detail?.references, home?.featuredServiceIds, "services");
  const featuredIndustries = referenced(detail?.references, home?.featuredIndustryIds, "industries");
  const featuredStories = referenced(detail?.references, home?.featuredCaseStudyIds, "case_studies");

  const postersOn = on.has("site.requirements");
  const jobsOn = on.has("site.job_board");
  const coursesOn = on.has("talent.training");
  const [banners, settings, metrics, about, services, industries, destinations, stories, news, homepageJobs, latestJobs, internships, courses, countries, faqs, posters, reviewCount] = await Promise.all([
    on.has("site.announcements") ? getHomepageBanners(sp.lang) : Promise.resolve([]),
    getSiteSettings(),
    has("metrics") ? settle("metrics", () => getPublicMetrics(), []) : Promise.resolve([]),
    has("about") ? settle("about", () => getSingletonData("about"), null) : Promise.resolve(null),
    has("services") && !featuredServices.length ? settle("services", () => getPublishedEntries("services", { limit: 24 }), EMPTY_PAGE) : Promise.resolve(EMPTY_PAGE),
    has("industries") && !featuredIndustries.length ? settle("industries", () => getPublishedEntries("industries", { limit: 12 }), EMPTY_PAGE) : Promise.resolve(EMPTY_PAGE),
    on.has("content.destinations") ? settle("destinations", () => getPublishedEntries("destinations", { limit: 60 }), EMPTY_PAGE) : Promise.resolve(EMPTY_PAGE),
    has("success_stories") && !featuredStories.length ? settle("case_studies", () => getPublishedEntries("case_studies", { limit: 3 }), EMPTY_PAGE) : Promise.resolve(EMPTY_PAGE),
    has("news") ? settle("news", () => getPublishedEntries("news", { limit: 3 }), EMPTY_PAGE) : Promise.resolve(EMPTY_PAGE),
    // Jobs and internships open on the job board (/jobs/…), courses in the course catalogue (/training/…).
    has("opportunities") && jobsOn ? settle("jobs.homepage", () => listFeaturedJobs({ placement: "homepage", limit: 3 }), []) : Promise.resolve([]),
    has("opportunities") && jobsOn ? settle("jobs.latest", () => searchJobs(parseJobSearchParams({ sort: "relevance", pageSize: "3" }), { kind: "public" }), null) : Promise.resolve(null),
    has("opportunities") && jobsOn ? settle("jobs.internships", () => searchJobs(parseJobSearchParams({ type: "internship", sort: "newest", pageSize: "3" }), { kind: "public" }), null) : Promise.resolve(null),
    has("opportunities") && coursesOn ? settle("courses", () => listPublicCourses({}, { page: 1, pageSize: 3, offset: 0 }), null) : Promise.resolve(null),
    settle("countries", () => listCountries(), []),
    on.has("content.faqs") ? settle("faqs.home", () => getPublishedEntries("faqs", { limit: 6 }), EMPTY_PAGE) : Promise.resolve(EMPTY_PAGE),
    postersOn ? loadPosterPage({ pageSize: clampCount(requirementsCount) }) : Promise.resolve({ items: [], total: 0, page: 1, pageSize: 0, pageCount: 0 }),
    on.has("site.worker_reviews") ? settle("worker_reviews", () => countPublicWorkerReviews(), 0) : Promise.resolve(0),
  ]);

  const assets: AssetMap = { ...(detail?.assets ?? {}), ...services.assets, ...stories.assets, ...news.assets };
  const serviceList = (featuredServices.length ? featuredServices : services.items).filter((s) => s.data.isActive !== false);
  const industryList = (featuredIndustries.length ? featuredIndustries : industries.items).slice(0, 12);
  const storyList = (featuredStories.length ? featuredStories : stories.items).slice(0, 3);
  const countryNames = Object.fromEntries(countries.map((c) => [c.code, c.name]));
  // Promoted homepage jobs first, then the most relevant public jobs, without duplicates.
  const jobIds = new Set<string>();
  const jobs = [...homepageJobs, ...(latestJobs?.items ?? [])].filter((j) => (jobIds.has(j.id) ? false : (jobIds.add(j.id), true))).slice(0, 3);
  const ctaBand = home?.ctaBand;
  const contactDetails = resolveContact(settings?.contact);
  const marqueeCountries = destinations.items.map((d) => ({
    code: d.data.countryCode,
    name: countryNames[d.data.countryCode] ?? d.title,
    href: d.path ?? `/global-reach/${d.slug}`,
  }));
  const section = (key: ResolvedSection["key"]) => sections.find((s) => s.key === key) ?? null;
  // The page opens with the hero, then the latest requirements (the owner wants them first for everyone), then the
  // destination rails. The designed core follows in a fixed order (visibility and headings still come from the CMS);
  // the remaining content sections follow in the CMS order. Bands alternate white / light grey.
  const CORE = new Set<ResolvedSection["key"]>(["metrics", "services", "opportunities", "employers", "candidates", "cta_band", "global_reach", "partners", "institutions"]);
  const tail = sections.filter((s) => !CORE.has(s.key));
  // The specification seed's closing band is treated as "not customised" so the new defaults show.
  const LEGACY_CTA_HEADINGS = new Set([BRAND.tagline, "Your next job could be abroad"]);
  const ctaCustomised = Boolean(ctaBand?.heading?.trim() && !LEGACY_CTA_HEADINGS.has(ctaBand.heading.trim()));
  const ctaPair: [HeroCta, HeroCta] = [
    usableHeroCta(ctaCustomised ? ctaBand?.primaryCta : null, { label: t("common.sendCv"), href: "/send-cv" }),
    usableHeroCta(ctaCustomised ? ctaBand?.secondaryCta : null, { label: t("common.exploreJobs"), href: "/jobs" }),
  ];
  const [ctaPrimary, ctaSecondary] = withoutSwitchedOff(on.has("site.quick_apply") ? ctaPair : withoutSendCv(ctaPair, t), t, linkOn);
  const servicesSection = section("services");
  const candidatesSection = section("candidates");
  const metricsSection = section("metrics");
  const opportunitiesSection = section("opportunities");
  const employersSection = section("employers");
  const ctaSection = section("cta_band");
  const reachSection = section("global_reach");
  const audiences = (["partners", "institutions"] as const).filter((k): k is AudienceKey & ("partners" | "institutions") => has(k));
  const hasOpportunities = jobs.length > 0 || (internships?.items.length ?? 0) > 0 || (courses?.items.length ?? 0) > 0;

  type Block = { key: string; render: (tone: SectionTone) => ReactNode };
  const blocks: Block[] = [];
  // "Who are you?" comes first so every visitor sees, in plain words, where to start.
  if (on.has("site.home_path_finder"))
    blocks.push({ key: "path_finder", render: (tone) => <PathFinderSection key="path_finder" tone={tone} t={t} canApply={on.has("site.quick_apply")} linkOn={linkOn} newLook={newLook} /> });
  if (servicesSection) blocks.push({ key: "services", render: (tone) => <FeaturedServicesSection key="services" tone={tone} services={serviceList} assets={assets} heading={servicesSection.heading} intro={servicesSection.intro} t={t} /> });
  if (on.has("site.home_manpower")) blocks.push({ key: "manpower", render: (tone) => <ManpowerSection key="manpower" tone={tone} t={t} linkOn={linkOn} /> });
  if (candidatesSection) blocks.push({ key: "candidates", render: (tone) => (on.has("site.how_it_works_home") && isJourneyLocale(t.locale) ? <HomeJourneySection key="candidates" tone={tone} heading={candidatesSection.heading} intro={candidatesSection.intro} locale={t.locale} linkOn={linkOn} /> : <HowItWorksSection key="candidates" tone={tone} heading={candidatesSection.heading} intro={candidatesSection.intro} t={t} />) });
  if (on.has("site.home_training")) blocks.push({ key: "training", render: (tone) => <TrainingTeaser key="training" tone={tone} t={t} canBook={on.has("site.bookings")} linkOn={linkOn} /> });
  // Approved reviews from placed workers (with their permission); nothing renders until one is approved.
  if (reviewCount > 0)
    blocks.push({
      key: "worker_reviews",
      render: (tone) => (
        <WorkerReviewsSection
          key="worker_reviews"
          tone={tone}
          limit={clampCount(reviewsCount)}
          showAllLink={linkOn("/success-stories")}
          eyebrow={t("reviews.eyebrow")}
          heading={t("reviews.title")}
          intro={t("reviews.intro")}
          allLabel={t("reviews.all")}
        />
      ),
    });
  if (metricsSection && metrics.length) blocks.push({ key: "metrics", render: (tone) => <MetricsSection key="metrics" tone={tone} metrics={metrics} heading={metricsSection.heading} intro={metricsSection.intro} t={t} /> });
  if (opportunitiesSection && hasOpportunities)
    blocks.push({
      key: "opportunities",
      render: (tone) => (
        <OpportunitiesSection key="opportunities" tone={tone} jobs={jobs} internships={internships?.items ?? []} courses={courses?.items ?? []} heading={opportunitiesSection.heading} t={t} />
      ),
    });
  if (employersSection) blocks.push({ key: "employers", render: (tone) => <EmployerBand key="employers" tone={tone} heading={employersSection.heading} intro={employersSection.intro} whatsappE164={contactDetails.whatsapp.e164} t={t} linkOn={linkOn} /> });
  for (const item of tail) {
    const text = { heading: item.heading, intro: item.intro, t };
    switch (item.key) {
      case "about":
        blocks.push({ key: item.key, render: (tone) => <AboutTeaser key={item.key} tone={tone} about={about} {...text} /> });
        break;
      case "industries":
        if (industryList.length) blocks.push({ key: item.key, render: (tone) => <IndustriesSection key={item.key} tone={tone} industries={industryList} {...text} /> });
        break;
      case "success_stories":
        if (storyList.length) blocks.push({ key: item.key, render: (tone) => <SuccessStoriesSection key={item.key} tone={tone} stories={storyList} assets={assets} {...text} /> });
        break;
      case "news":
        if (news.items.length) blocks.push({ key: item.key, render: (tone) => <NewsSection key={item.key} tone={tone} news={news.items} assets={assets} {...text} /> });
        break;
      default:
        break;
    }
  }
  if (audiences.length) blocks.push({ key: "audiences", render: (tone) => <AudienceCards key="audiences" tone={tone === "subtle" ? "subtle" : "white"} audiences={audiences} t={t} /> });
  if (faqs.items.length) blocks.push({ key: "faq", render: (tone) => <HomeFaqSection key="faq" tone={tone} faqs={faqs.items} t={t} /> });
  // Only orders and hides what is already here (switches and Content > Homepage still decide); tones follow the new order.
  if (homeLayout) arrangeHomeBlocks(blocks, homeLayout);
  // The rails band after the hero is grey, so the first block is white and they alternate from there.
  const toneAt = (index: number): SectionTone => (index % 2 === 0 ? "white" : "subtle");
  const closingTone = toneAt(blocks.length);
  const contactTone = toneAt(blocks.length + 1);

  const sameAs = (settings?.socialLinks ?? []).map((s) => s.url).filter((u): u is string => typeof u === "string" && /^https?:\/\//.test(u));
  const organization = buildLocalBusinessJsonLd({
    name: contactDetails.businessName || CONTACT.businessName,
    alternateName: BRAND.name,
    legalName: settings?.legalEntity?.name?.trim() || BRAND.legalEntity,
    url: absoluteUrl("/"),
    logo: absoluteUrl("/icon"),
    slogan: BRAND.statement,
    description: DEFAULT_SEO.description,
    address: {
      streetAddress: settings?.legalEntity?.registeredAddress?.trim() || "B-Block, Plot D-6, Autonagar, Gajuwaka",
      addressLocality: "Visakhapatnam",
      addressRegion: "Andhra Pradesh",
      postalCode: "530012",
      addressCountry: "IN",
    },
    phones: contactDetails.phones.map((p) => p.e164),
    email: contactDetails.emails[0] ?? null,
    hours: contactDetails.hours,
    mapUrl: contactDetails.mapsUrl,
    sameAs: [...sameAs, contactDetails.whatsappGroupUrl ?? CONTACT.whatsappChannelUrl],
  });

  return (
    <div {...publicLocaleProps(t.locale)}>
      {detail?.preview ? null : <JsonLd data={organization} />}
      <PreviewRibbon show={Boolean(detail?.preview)} />
      {/* pub-counted: the section labels below the hero are numbered 01, 02 … while site.new_look is on (CSS counter, see globals.css). */}
      <RevealScope className="pub-counted">
        <HomeHero hero={home?.hero} openRequirements={posters.total} posters={on.has("site.hero_slideshow") ? posters.items : []} canApply={on.has("site.quick_apply")} newLook={newLook} linkOn={linkOn} t={t} />
        <RequirementsSection posters={posters.items} showRefer={on.has("site.referrals")} canApply={on.has("site.quick_apply")} gridClassName="xl:grid-cols-3" sizes="(min-width: 768px) 33vw, (min-width: 480px) 50vw, 100vw" priorityCount={0} t={t} />
        {banners.length ? (
          <div className="border-y border-border bg-teal-soft/60" data-testid="homepage-banners">
            <ul className="container-page divide-y divide-border">
              {banners.map((b) => {
                const safe = sanitizeHref(b.linkUrl);
                const href = safe && linkOn(safe) ? safe : null;
                return (
                  <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm text-foreground">
                    <Megaphone aria-hidden="true" className="size-4 shrink-0 text-teal-strong" />
                    <strong className="font-semibold">{b.title}</strong>
                    {b.body ? <span className="text-muted-foreground">{b.body}</span> : null}
                    {href ? (
                      <Link href={href} className="font-semibold text-teal-strong underline underline-offset-4">
                        {b.linkLabel?.trim() || t("common.learnMore")}
                      </Link>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
        {on.has("site.home_destinations") ? (
          <DestinationMarquees
            landingLinks={on.has("site.landing_pages")}
            countries={marqueeCountries}
            heading={reachSection?.heading}
            intro={reachSection?.intro}
            guidesHref={reachSection && destinations.items.length ? "/global-reach" : null}
            tradeIcons={on.has("site.trade_icons_home")}
            newLook={newLook}
            t={t}
          />
        ) : null}
        {blocks.map((block, index) => block.render(toneAt(index)))}
        {ctaSection ? (
          <CtaBand
            location="home_cta_band"
            tone={closingTone === "subtle" ? "subtle" : "white"}
            heading={ctaSection.heading || (ctaCustomised ? ctaBand?.heading?.trim() : null) || t("ctaBand.heading")}
            body={ctaSection.intro || (ctaCustomised ? ctaBand?.body?.trim() : null) || t("ctaBand.body")}
            primary={{ ...ctaPrimary, id: "cta_band_primary" }}
            secondary={{ ...ctaSecondary, id: "cta_band_secondary" }}
          />
        ) : null}
        <ContactBand
          tone={ctaSection ? contactTone : closingTone}
          contact={contactDetails}
          channel={{ url: contactDetails.whatsappGroupUrl ?? CONTACT.whatsappChannelUrl, kind: contactDetails.whatsappGroupUrl ? "group" : "channel" }}
          t={t}
        />
      </RevealScope>
    </div>
  );
}
