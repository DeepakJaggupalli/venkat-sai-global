import { ArrowRight, Megaphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { InstallAppButton } from "@/components/public/install-app-button";
import { PageHero } from "@/components/public/page-hero";
import { JobAlerts } from "@/components/public/push/job-alerts";
import { TelegramAlertsLink } from "@/components/telegram-alerts/telegram-link";
import { CallButton, CONTACT_BUTTON_STYLES, FollowWhatsAppLink, WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { loadPosterCountries, loadPosterPage, whatsappGroupUrlFrom } from "@/components/public/requirements/data";
import { getSiteSettings } from "@/components/public/site-data";
import { PosterGrid } from "@/components/public/requirements/poster-card";
import { QuickCvCta } from "@/components/public/requirements/quick-cv-cta";
import { buildPageMetadata, linkCheck } from "@/components/public/server";
import { EmptyState } from "@/components/shared/empty-state";
import { IfFeature } from "@/components/shared/if-feature";
import { LinkTabs } from "@/components/shared/link-tabs";
import { Pagination } from "@/components/shared/pagination";
import { sp as pick, type SearchParams } from "@/lib/http";
import { cn } from "@/lib/utils";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";

type Props = { searchParams: Promise<SearchParams> };

function parseFilters(sp: SearchParams): { country: string | undefined; page: number } {
  const country = pick(sp, "country")?.toUpperCase();
  const page = Number.parseInt(pick(sp, "page") ?? "1", 10);
  return { country: country && /^[A-Z]{2}$/.test(country) ? country : undefined, page: Number.isFinite(page) && page > 0 && page < 10_000 ? page : 1 };
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { country, page } = parseFilters(await searchParams);
  return buildPageMetadata({
    title: "Latest Gulf and overseas job requirements",
    description: "Current overseas job requirements in the UAE, Saudi Arabia, Qatar and more: trades, countries, salary and benefits. Free to apply. Send your CV or WhatsApp us.",
    path: country ? `/requirements?country=${country}` : "/requirements",
    noindex: page > 1,
  });
}

export default async function RequirementsPage({ searchParams }: Props) {
  await requireFeature("site.requirements");
  const linkOn = await linkCheck();
  const [canApply, tradeIcons] = await Promise.all([featureOn("site.quick_apply"), featureOn("site.trade_icons_cards")]);
  const sp = await searchParams;
  const { country, page } = parseFilters(sp);
  const [result, countries, settings] = await Promise.all([loadPosterPage({ page, pageSize: 12, country }), loadPosterCountries(), getSiteSettings()]);
  const countryName = country ? (countries.find((c) => c.code === country)?.name ?? country) : null;

  return (
    <>
      <PageHero
        eyebrow="Jobs abroad"
        title="Latest requirements"
        intro="Current requirements from our overseas employers. Send your CV and trade, or message us on WhatsApp, and our team will call you. We never charge candidates to apply."
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Requirements" }]}
        actions={
          <>
            {canApply ? (
              <Link href="/send-cv" className={cn(CONTACT_BUTTON_STYLES.call, "group/cv")}>
                Send your CV
                <ArrowRight aria-hidden="true" className="size-4! transition-transform duration-150 group-hover/cv:translate-x-0.5 motion-reduce:transition-none" />
              </Link>
            ) : null}
            <WhatsAppButton message="Hello Venkat Sai, I would like to know about your latest requirements." />
            <CallButton className={CONTACT_BUTTON_STYLES.outline} />
          </>
        }
      />
      <div className="container-page pb-12 sm:pb-16">
        <JobAlerts countries={countries} defaultCountry={country} className="mb-8" />
        <TelegramAlertsLink className="mb-8" />
        {countries.length > 1 ? (
          <LinkTabs
            label="Filter by country"
            className="mb-8"
            items={[{ href: "/requirements", label: "All countries" }, ...countries.map((c) => ({ href: `/requirements?country=${c.code}`, label: c.name }))]}
            activeHref={country ? `/requirements?country=${country}` : "/requirements"}
          />
        ) : null}
        {result.items.length ? (
          <>
            <h2 className="sr-only">{countryName ? `Requirements in ${countryName}` : "All requirements"}</h2>
            <PosterGrid posters={result.items} label={countryName ? `Requirements in ${countryName}` : "Latest requirements"} canApply={canApply} tradeIcons={tradeIcons} />
            <Pagination className="mt-10" pathname="/requirements" searchParams={sp} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="requirements" />
          </>
        ) : (
          <EmptyState
            icon={<Megaphone />}
            titleAs="h2"
            title={countryName ? `No current requirements for ${countryName}` : "No requirements posted right now"}
            description="New requirements are posted here as soon as employers send them. Send your CV and trade now and we will call you when a suitable job comes up."
            primaryAction={canApply ? { label: "Send your CV", href: "/send-cv" } : undefined}
            secondaryAction={country ? { label: "All countries", href: "/requirements", variant: "outline" } : linkOn("/jobs") ? { label: "Browse jobs", href: "/jobs", variant: "outline" } : undefined}
          />
        )}
      </div>
      <div className="container-page flex flex-col gap-4 pb-16 sm:flex-row sm:flex-wrap sm:items-center">
        <FollowWhatsAppLink groupUrl={whatsappGroupUrlFrom(settings)} className="w-full sm:w-auto" />
        <Link href="/requirements/submit" className={cn(CONTACT_BUTTON_STYLES.outline, "w-full sm:w-auto")} data-testid="post-requirement-link">
          Hiring? Post a requirement
        </Link>
        <IfFeature feature="site.install_app">
          <InstallAppButton />
        </IfFeature>
      </div>
      <QuickCvCta />
    </>
  );
}
