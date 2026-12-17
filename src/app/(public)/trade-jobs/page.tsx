import { Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { JsonLd } from "@/components/public/json-ld";
import { PageHero } from "@/components/public/page-hero";
import { LandingActions, LinkChips } from "@/components/public/seo-landing/blocks";
import { buildPageMetadata } from "@/components/public/server";
import { stockPhoto } from "@/content/stock-photos";
import { absoluteUrl } from "@/lib/env";
import { COUNTRIES, countryPath, JOBS_ABROAD_PATH, tradePath, TRADE_JOBS_PATH, TRADES } from "@/modules/seo-landing/registry";
import { breadcrumbJsonLd } from "@/modules/seo-landing/structured-data";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { TradeIcon } from "@/components/brand/trade-icons/trade-icon";

export const metadata: Metadata = buildPageMetadata({
  title: "Trade jobs abroad for Indian workers",
  description: "Welder, pipe fitter, electrician, rigger, driver and more: overseas trade jobs in the Gulf and Europe for Indian workers. Applying through Venkat Sai is free.",
  path: TRADE_JOBS_PATH,
});

/** Every trade with a landing page, then the countries. */
export default async function TradeJobsHub() {
  await requireFeature("site.landing_pages");
  const icons = await featureOn("site.trade_icons");
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", url: absoluteUrl("/") }, { name: "Trade jobs abroad", url: absoluteUrl(TRADE_JOBS_PATH) }])} />
      <PageHero
        eyebrow="Trade jobs abroad"
        title="Overseas jobs by trade"
        intro={<p>Pick your trade to see current openings abroad, what employers ask for, and the tests and certificates that help you get selected.</p>}
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Trade jobs abroad" }]}
        actions={<LandingActions whatsappMessage="Hello Venkat Sai, I am looking for a job abroad in my trade." />}
        photo={stockPhoto("workshop")}
      />
      <div className="container-page space-y-12 pb-16 sm:pb-24">
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="trade-hub-list">
          {TRADES.map((t) => (
            <li key={t.slug}>
              <Link href={tradePath(t.slug)} className="flex h-full items-start gap-3 rounded-3xl border border-border bg-white p-5 transition-colors hover:border-teal/50 hover:bg-teal-soft/40">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-teal-soft text-teal-strong" aria-hidden="true">
                  {icons ? <TradeIcon slug={t.slug} className="size-5" /> : <Wrench className="size-5" />}
                </span>
                <span className="min-w-0">
                  <span className="block font-heading font-semibold text-navy">{t.name} jobs abroad</span>
                  <span className="mt-1 line-clamp-2 block text-sm text-muted-foreground">{t.metaDescription}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <LinkChips title="Jobs by country" links={[{ href: JOBS_ABROAD_PATH, label: "All countries" }, ...COUNTRIES.map((c) => ({ href: countryPath(c.slug), label: `Jobs in ${c.name}` }))]} />
      </div>
    </>
  );
}
