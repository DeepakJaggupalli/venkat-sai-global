import type { Metadata } from "next";
import Link from "next/link";

import { Flag } from "@/components/public/flag";
import { JsonLd } from "@/components/public/json-ld";
import { PageHero } from "@/components/public/page-hero";
import { LandingActions, LinkChips, OpeningsBlock } from "@/components/public/seo-landing/blocks";
import { buildPageMetadata, linkCheck } from "@/components/public/server";
import { stockPhoto } from "@/content/stock-photos";
import { absoluteUrl } from "@/lib/env";
import { loadOpenings } from "@/modules/seo-landing/openings";
import { CITIES, COUNTRIES, countryPath, GULF_SLUGS, JOBS_ABROAD_PATH, LOCAL_PAGE_PATH, tradePath, TRADES } from "@/modules/seo-landing/registry";
import { breadcrumbJsonLd, openingsJsonLd } from "@/modules/seo-landing/structured-data";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = buildPageMetadata({
  title: "Jobs abroad for Indian workers by country",
  description: "Overseas jobs in the UAE, Saudi Arabia, Qatar, Kuwait, Oman and Bahrain for Indian tradespeople: current openings and how hiring works. Free to apply.",
  path: JOBS_ABROAD_PATH,
});

/** Hub: every country (with how many openings are live), Gulf cities, trades and the latest openings. */
export default async function JobsAbroadHub() {
  await requireFeature("site.landing_pages");
  const linkOn = await linkCheck();
  const openings = await loadOpenings({});
  const counts = new Map<string, number>();
  for (const p of openings.posters) if (p.countryCode) counts.set(p.countryCode, (counts.get(p.countryCode) ?? 0) + 1);
  const gulf = COUNTRIES.filter((c) => GULF_SLUGS.has(c.slug));
  const others = COUNTRIES.filter((c) => !GULF_SLUGS.has(c.slug));
  const openingUrls = [...openings.posters.filter((p) => linkOn(p.href)).map((p) => absoluteUrl(p.href)), ...(linkOn("/jobs") ? openings.jobs : []).map((j) => absoluteUrl(`/jobs/${j.slug}`))];

  const grid = (list: typeof COUNTRIES, label: string) => (
    <section aria-label={label} className="space-y-4">
      <h2 className="font-heading text-2xl font-semibold text-navy">{label}</h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="country-hub-list">
        {list.map((c) => {
          const n = counts.get(c.countryCode) ?? 0;
          return (
            <li key={c.slug}>
              <Link href={countryPath(c.slug)} className="flex h-full items-start gap-4 rounded-3xl border border-border bg-white p-5 transition-colors hover:border-teal/50 hover:bg-teal-soft/40">
                <Flag code={c.countryCode} className="mt-1 h-6 w-auto rounded-sm" />
                <span className="min-w-0">
                  <span className="block font-heading font-semibold text-navy">Jobs in {c.name}</span>
                  <span className="mt-1 line-clamp-2 block text-sm text-muted-foreground">{c.metaDescription}</span>
                  {n ? (
                    <span className="mt-2 inline-flex rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success-strong">
                      {n} requirement{n === 1 ? "" : "s"} open now
                    </span>
                  ) : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Home", url: absoluteUrl("/") },
            { name: "Jobs abroad", url: absoluteUrl(JOBS_ABROAD_PATH) },
          ]),
          ...[openingsJsonLd("Latest overseas openings", openingUrls)].filter((x): x is Record<string, unknown> => x !== null),
        ]}
      />
      <PageHero
        eyebrow="Jobs abroad"
        title="Overseas jobs for Indian workers"
        intro={
          <p>
            Choose a country to see the requirements we are recruiting for now, how hiring from India works, the documents you need and where to get help. Venkat Sai never charges candidates a placement fee.
          </p>
        }
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Jobs abroad" }]}
        actions={<LandingActions whatsappMessage="Hello Venkat Sai, I am looking for a job abroad." />}
        photo={stockPhoto("overseas")}
      />
      <div className="container-page space-y-12 pb-12">
        {grid(gulf, "Gulf countries")}
        {grid(others, "Asia and Europe")}
        <div className="grid gap-8 lg:grid-cols-2">
          <LinkChips title="Gulf cities" links={CITIES.map((c) => ({ href: countryPath(c.slug), label: `Jobs in ${c.name}` }))} testId="hub-city-links" />
          <LinkChips title="Jobs by trade" links={TRADES.map((t) => ({ href: tradePath(t.slug), label: `${t.name} jobs abroad` }))} testId="hub-trade-links" />
        </div>
        <p className="text-sm">
          Live in Andhra Pradesh?{" "}
          <Link href={LOCAL_PAGE_PATH} className="font-semibold text-teal-strong underline-offset-4 hover:underline">
            Overseas jobs from Visakhapatnam
          </Link>
        </p>
      </div>
      <OpeningsBlock
        heading="Latest openings in all countries"
        openings={openings}
        emptyTitle="No openings listed right now"
        emptyText="New requirements come in often. Send your CV once and we will contact you on WhatsApp when a job matches your trade."
      />
    </>
  );
}
