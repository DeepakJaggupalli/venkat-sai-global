import { ArrowRight, Info } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { JsonLd } from "@/components/public/json-ld";
import { PageHero } from "@/components/public/page-hero";
import { LandingActions, LinkChips } from "@/components/public/seo-landing/blocks";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { buildPageMetadata } from "@/components/public/server";
import { IfFeature } from "@/components/shared/if-feature";
import { absoluteUrl } from "@/lib/env";
import { ARABIC_FOR_WORK, ARABIC_FOR_WORK_PATH, ARABIC_PHRASES, PHRASE_GROUPS } from "@/modules/seo-landing/content/arabic-phrases";
import { BEFORE_YOU_FLY_PATH } from "@/modules/seo-landing/content/before-you-fly";
import { JOBS_ABROAD_PATH } from "@/modules/seo-landing/registry";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";

import { HowToRead, PhraseGroupSection, SamplePhrases } from "./phrasebook";

export const metadata: Metadata = buildPageMetadata({ title: ARABIC_FOR_WORK.title, description: ARABIC_FOR_WORK.metaDescription, path: ARABIC_FOR_WORK_PATH });

/** On paper only the phrasebook prints: no site header or footer, breadcrumbs or buttons; tables whole, rows kept together. */
const PRINT_CSS = `@media print {
  @page { margin: 12mm; }
  :has(> #main-content) > :not(#main-content) { display: none !important; }
  #arabic-for-work nav[aria-label="Breadcrumb"] { display: none !important; }
  #arabic-for-work [data-slot="table-container"] { overflow: visible !important; }
  #arabic-for-work tr { break-inside: avoid; }
  #arabic-for-work h2 { break-after: avoid; }
}`;

const SAMPLE = ARABIC_FOR_WORK.sampleIds.flatMap((id) => ARABIC_PHRASES.filter((p) => p.id === id));

/**
 * /arabic-for-work: printable Arabic phrasebook for workers going to Gulf jobs. Safety words first, then everyday
 * topics; every phrase with the Arabic, a sound guide in English letters, Telugu and Hindi, and a short note.
 */
export default async function ArabicForWorkPage() {
  await requireFeature("site.arabic_phrasebook");
  const url = absoluteUrl(ARABIC_FOR_WORK_PATH);
  const jobsAbroad = await featureOn("site.landing_pages");

  return (
    <div id="arabic-for-work">
      <style>{PRINT_CSS}</style>
      <JsonLd
        data={[
          breadcrumbJsonLd([{ name: "Home", url: absoluteUrl("/") }, ...(jobsAbroad ? [{ name: "Jobs abroad", url: absoluteUrl(JOBS_ABROAD_PATH) }] : []), { name: "Arabic for work", url }]),
          webPageJsonLd({ name: ARABIC_FOR_WORK.h1, description: ARABIC_FOR_WORK.metaDescription, url }),
        ]}
      />
      <PageHero
        eyebrow="Phrasebook"
        title={ARABIC_FOR_WORK.h1}
        intro={
          <>
            {ARABIC_FOR_WORK.intro.map((p, i) => (
              <p key={i} className={i ? "mt-3" : undefined}>
                {p}
              </p>
            ))}
          </>
        }
        meta={
          <span>
            {ARABIC_PHRASES.length} phrases in {PHRASE_GROUPS.length} topics
          </span>
        }
        breadcrumbs={[{ label: "Home", href: "/" }, ...(jobsAbroad ? [{ label: "Jobs abroad", href: JOBS_ABROAD_PATH }] : []), { label: "Arabic for work" }]}
        actions={
          <div className="flex flex-wrap gap-3 print:hidden">
            <PrintButton />
            <LandingActions whatsappMessage="Hello Venkat Sai, I am looking for a job in the Gulf." />
          </div>
        }
        visual={<SamplePhrases phrases={SAMPLE} />}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page space-y-12">
          <div className="print:hidden">
            <LinkChips title="Jump to a topic" links={PHRASE_GROUPS.map((g) => ({ href: `#${g.id}`, label: g.title }))} testId="arabic-topics" />
          </div>
          <HowToRead points={ARABIC_FOR_WORK.howToRead} />

          {PHRASE_GROUPS.map((g) => (
            <PhraseGroupSection key={g.id} group={g} />
          ))}

          <IfFeature feature="site.before_you_fly">
            <section aria-labelledby="arabic-next-step" className="rounded-3xl border border-teal/40 bg-teal-soft p-6 sm:p-8 print:hidden" data-testid="arabic-before-you-fly">
              <h2 id="arabic-next-step" className="font-heading text-xl font-semibold text-navy">
                Getting ready to travel?
              </h2>
              <p className="mt-2 max-w-2xl leading-relaxed text-foreground/85">Go through the before-you-fly checklist with your family: documents, the medical test, emigration clearance, insurance and the help numbers to save.</p>
              <Link href={BEFORE_YOU_FLY_PATH} className="mt-4 inline-flex min-h-11 items-center gap-1.5 font-semibold text-teal-strong underline-offset-4 hover:underline">
                Read the before-you-fly checklist
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </section>
          </IfFeature>

          <p className="flex max-w-3xl items-start gap-2 rounded-2xl bg-white p-4 text-sm text-muted-foreground" data-testid="arabic-note">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{ARABIC_FOR_WORK.closingNote}</span>
          </p>
        </div>
      </section>
    </div>
  );
}
