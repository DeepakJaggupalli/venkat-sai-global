import { ChevronDown, PhoneCall } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { JsonLd } from "@/components/public/json-ld";
import { PageHero } from "@/components/public/page-hero";
import { FaqBlock, GuideSections, KeyFactsBlock, LandingActions, LinkChips, OfficialLinks, ReviewNote } from "@/components/public/seo-landing/blocks";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { buildPageMetadata } from "@/components/public/server";
import { IfFeature } from "@/components/shared/if-feature";
import { stockPhoto } from "@/content/stock-photos";
import { absoluteUrl } from "@/lib/env";
import { ARABIC_FOR_WORK_PATH } from "@/modules/seo-landing/content/arabic-phrases";
import { BEFORE_YOU_FLY, BEFORE_YOU_FLY_COUNTRY_SECTIONS, BEFORE_YOU_FLY_PATH } from "@/modules/seo-landing/content/before-you-fly";
import { OFFER_CHECK_PATH } from "@/modules/offer-check/rules";
import { COUNTRIES, countryPath, GULF_SLUGS, JOBS_ABROAD_PATH } from "@/modules/seo-landing/registry";
import { breadcrumbJsonLd, faqJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = buildPageMetadata({ title: BEFORE_YOU_FLY.title, description: BEFORE_YOU_FLY.metaDescription, path: BEFORE_YOU_FLY_PATH });

const GULF = COUNTRIES.filter((c) => GULF_SLUGS.has(c.slug));

/**
 * /before-you-fly: the checklist for workers going to a Gulf job and their families (printable). General steps with
 * official sources, help numbers, then each Gulf country's documents, medical, rights and help from its reviewed page.
 */
export default async function BeforeYouFlyPage() {
  await requireFeature("site.before_you_fly");
  const url = absoluteUrl(BEFORE_YOU_FLY_PATH);
  const faq = faqJsonLd(BEFORE_YOU_FLY.faqs);

  return (
    <>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: "Home", url: absoluteUrl("/") },
            { name: "Jobs abroad", url: absoluteUrl(JOBS_ABROAD_PATH) },
            { name: "Before you fly", url },
          ]),
          webPageJsonLd({ name: BEFORE_YOU_FLY.h1, description: BEFORE_YOU_FLY.metaDescription, url, reviewedOn: BEFORE_YOU_FLY.reviewedOn, about: "Working in the Gulf countries from India" }),
          ...(faq ? [faq] : []),
        ]}
      />
      <PageHero
        eyebrow="Checklist"
        title={BEFORE_YOU_FLY.h1}
        intro={
          <>
            {BEFORE_YOU_FLY.intro.map((p, i) => (
              <p key={i} className={i ? "mt-3" : undefined}>
                {p}
              </p>
            ))}
          </>
        }
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Jobs abroad", href: JOBS_ABROAD_PATH }, { label: "Before you fly" }]}
        actions={
          <div className="flex flex-wrap gap-3">
            <PrintButton />
            <LandingActions whatsappMessage="Hello Venkat Sai, I have a question before I travel for my job." />
          </div>
        }
        photo={stockPhoto("departure")}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-12">
            <GuideSections sections={BEFORE_YOU_FLY.steps} idPrefix="step" />

            <section aria-labelledby="by-country" className="max-w-3xl" data-testid="before-you-fly-countries">
              <h2 id="by-country" className="font-heading text-2xl font-semibold text-navy">
                Your country: documents, medical, rights and help
              </h2>
              <p className="mt-3 leading-relaxed text-foreground/85">Open the country you are going to.</p>
              <div className="mt-5 divide-y divide-border rounded-3xl border border-border bg-white">
                {GULF.map((c) => {
                  const medical = c.keyFacts.filter((f) => f.label === "Medical" || /medical/i.test(f.value));
                  const sections = c.sections.filter((s) => BEFORE_YOU_FLY_COUNTRY_SECTIONS.test(s.heading));
                  return (
                    <details key={c.slug} className="group p-5">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-heading text-lg font-semibold text-foreground [&::-webkit-details-marker]:hidden">
                        Going to {c.name}
                        <ChevronDown aria-hidden="true" className="size-5 shrink-0 transition-transform group-open:rotate-180" />
                      </summary>
                      <div className="mt-5 space-y-6">
                        {medical.length ? <KeyFactsBlock facts={medical} title={`Medical test for ${c.name}`} /> : null}
                        <GuideSections sections={sections} headingLevel={3} idPrefix={`c-${c.slug}`} />
                        <Link href={countryPath(c.slug)} className="inline-flex min-h-11 items-center font-semibold text-teal-strong underline-offset-4 hover:underline">
                          Jobs in {c.name} and the full guide
                        </Link>
                      </div>
                    </details>
                  );
                })}
              </div>
            </section>

            <FaqBlock faqs={BEFORE_YOU_FLY.faqs} />
            <ReviewNote reviewedOn={BEFORE_YOU_FLY.reviewedOn} />
          </div>

          <aside className="space-y-6" aria-label="Help numbers and links">
            <section aria-labelledby="help-numbers" className="rounded-3xl border border-teal/40 bg-teal-soft p-6" data-testid="help-numbers">
              <h2 id="help-numbers" className="flex items-center gap-2 font-heading text-lg font-semibold text-navy">
                <PhoneCall aria-hidden="true" className="size-5 text-teal-strong" />
                Save these numbers
              </h2>
              <ul className="mt-4 space-y-4 text-sm">
                {BEFORE_YOU_FLY.helpLines.map((h) => (
                  <li key={h.name}>
                    <p className="font-semibold text-foreground">{h.name}</p>
                    {h.lines.map((l) => (
                      <p key={l} className="text-foreground/85">
                        {l}
                      </p>
                    ))}
                    <a href={h.source.url} target="_blank" rel="noopener noreferrer nofollow" className="text-xs font-medium text-teal-strong underline-offset-4 hover:underline">
                      Source: {h.source.label}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
            <OfficialLinks links={[...new Map(GULF.flatMap((c) => c.officialLinks).map((l) => [l.url, l])).values()].slice(0, 12)} />
            <IfFeature feature="site.arabic_phrasebook">
              <LinkChips title="Learn a few Arabic words" links={[{ href: ARABIC_FOR_WORK_PATH, label: "Arabic for work: phrasebook" }]} testId="before-you-fly-arabic" />
            </IfFeature>
            <IfFeature feature="site.offer_check">
              <LinkChips title="Got a job offer?" links={[{ href: OFFER_CHECK_PATH, label: "Check your offer letter" }]} testId="before-you-fly-offer-check" />
            </IfFeature>
            <LinkChips title="Jobs by country" links={GULF.map((c) => ({ href: countryPath(c.slug), label: `Jobs in ${c.name}` }))} />
          </aside>
        </div>
      </section>
    </>
  );
}
