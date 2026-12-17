import { MapPin, Phone } from "lucide-react";
import type { Metadata } from "next";

import { JsonLd } from "@/components/public/json-ld";
import { buildLocalBusinessJsonLd } from "@/components/public/local-business";
import { PageHero } from "@/components/public/page-hero";
import { FaqBlock, GuideSections, LandingActions, LinkChips, OpeningsBlock } from "@/components/public/seo-landing/blocks";
import { buildPageMetadata, linkCheck } from "@/components/public/server";
import { CONTACT } from "@/config/contact";
import { BRAND, DEFAULT_SEO } from "@/config/site";
import { stockPhoto } from "@/content/stock-photos";
import { absoluteUrl } from "@/lib/env";
import { loadOpenings } from "@/modules/seo-landing/openings";
import { COUNTRIES, countryPath, GULF_SLUGS, JOBS_ABROAD_PATH, LOCAL, LOCAL_PAGE_PATH, tradePath, TRADES } from "@/modules/seo-landing/registry";
import { breadcrumbJsonLd, faqJsonLd, openingsJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = buildPageMetadata({ title: LOCAL.title, description: LOCAL.metaDescription, path: LOCAL_PAGE_PATH });

/** Local page for Visakhapatnam and Andhra Pradesh: the Autonagar office, what you can do there, openings, FAQs. */
export default async function LocalPage() {
  await requireFeature("site.landing_pages");
  const linkOn = await linkCheck();
  const openings = await loadOpenings({});
  const url = absoluteUrl(LOCAL_PAGE_PATH);
  const openingUrls = [...openings.posters.filter((p) => linkOn(p.href)).map((p) => absoluteUrl(p.href)), ...(linkOn("/jobs") ? openings.jobs : []).map((j) => absoluteUrl(`/jobs/${j.slug}`))];
  const business = buildLocalBusinessJsonLd({
    name: CONTACT.businessName,
    alternateName: BRAND.name,
    legalName: BRAND.legalEntity,
    url: absoluteUrl("/"),
    logo: absoluteUrl("/icon"),
    description: DEFAULT_SEO.description,
    address: { streetAddress: "B-Block, Plot D-6, Autonagar, Gajuwaka", addressLocality: "Visakhapatnam", addressRegion: "Andhra Pradesh", postalCode: "530012", addressCountry: "IN" },
    phones: CONTACT.phones.map((p) => p.e164),
    email: CONTACT.emails.primary,
    mapUrl: CONTACT.maps.shareUrl,
    sameAs: [CONTACT.whatsappChannelUrl],
  });

  return (
    <>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Home", url: absoluteUrl("/") },
            { name: "Overseas jobs from Visakhapatnam", url },
          ]),
          webPageJsonLd({ name: LOCAL.h1, description: LOCAL.metaDescription, url, reviewedOn: LOCAL.reviewedOn, about: "Visakhapatnam, Andhra Pradesh, India" }),
          business,
          ...[faqJsonLd(LOCAL.faqs), openingsJsonLd("Current overseas openings", openingUrls)].filter((x): x is Record<string, unknown> => x !== null),
        ]}
      />
      <PageHero
        eyebrow="Visakhapatnam"
        title={LOCAL.h1}
        intro={
          <>
            {LOCAL.intro.map((p, i) => (
              <p key={i} className={i ? "mt-3" : undefined}>
                {p}
              </p>
            ))}
          </>
        }
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Overseas jobs from Visakhapatnam" }]}
        actions={<LandingActions whatsappMessage="Hello Venkat Sai, I am in Andhra Pradesh and looking for a job abroad." />}
        photo={stockPhoto("workshop")}
      />
      <section className="container-page pb-4">
        <div className="grid gap-6 rounded-3xl border border-border bg-white p-6 shadow-card sm:p-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" data-testid="local-office">
          <div className="space-y-3">
            <h2 className="font-heading text-xl font-semibold text-navy">Our office</h2>
            <p className="flex items-start gap-2 text-foreground/85">
              <MapPin aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
              <span>
                {CONTACT.businessName}
                <br />
                {CONTACT.address.lines.join(", ")}
              </span>
            </p>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-foreground/85">
              <Phone aria-hidden="true" className="size-5 shrink-0 text-teal-strong" />
              {CONTACT.phones.slice(0, 3).map((p) => (
                <a key={p.e164} href={`tel:${p.e164}`} className="font-medium underline-offset-4 hover:underline">
                  {p.display}
                </a>
              ))}
            </p>
            <a href={CONTACT.maps.shareUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-full border border-border px-5 text-sm font-semibold hover:bg-surface-subtle">
              Directions on Google Maps
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </div>
          <iframe
            title="Map: Venkat Sai Welding Works and Testing Center, Autonagar, Visakhapatnam"
            src={CONTACT.maps.embedUrl}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            className="h-64 w-full rounded-2xl border border-border md:h-full"
          />
        </div>
      </section>
      <OpeningsBlock
        heading="Overseas openings you can apply for from Visakhapatnam"
        openings={openings}
        emptyTitle="No openings listed right now"
        emptyText="New requirements come in often. Send your CV once, or visit our Autonagar office, and we will contact you on WhatsApp when a job matches your trade."
      />
      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-12">
            <GuideSections sections={LOCAL.sections} />
            <FaqBlock faqs={LOCAL.faqs} />
          </div>
          <aside className="space-y-6" aria-label="Jobs abroad by country and trade">
            <LinkChips title="Jobs by country" links={[{ href: JOBS_ABROAD_PATH, label: "All countries" }, ...COUNTRIES.filter((c) => GULF_SLUGS.has(c.slug)).map((c) => ({ href: countryPath(c.slug), label: `Jobs in ${c.name}` }))]} />
            <LinkChips title="Jobs by trade" links={TRADES.slice(0, 10).map((t) => ({ href: tradePath(t.slug), label: `${t.name} jobs abroad` }))} />
          </aside>
        </div>
      </section>
    </>
  );
}
