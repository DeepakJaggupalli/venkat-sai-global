import { ChevronDown, ExternalLink, FileUser, Info, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { JobMiniCard } from "@/components/public/opportunity-cards";
import { PosterGrid } from "@/components/public/requirements/poster-card";
import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { Section, SectionHeading } from "@/components/public/section";
import { IfFeature } from "@/components/shared/if-feature";
import { printDate } from "@/modules/documents/content";
import type { Openings } from "@/modules/seo-landing/openings";
import { featureOn } from "@/modules/settings/feature-gate";
import type { ContentSection, Fact, FaqItem, Source } from "@/modules/seo-landing/types";

/**
 * Shared blocks for the search landing pages (/jobs-abroad, /trade-jobs, /overseas-jobs-visakhapatnam): live
 * openings first, then key facts, guide sections with their sources, FAQs, related links and the review note.
 */

const PILL_DARK =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-foreground px-6 text-base font-semibold text-white transition-colors hover:bg-[#26262b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_svg]:size-5";

export function SendCvButton({ label = "Send your CV, free" }: { label?: string }) {
  return (
    <IfFeature feature="site.quick_apply">
      <Link href="/send-cv" className={PILL_DARK} data-testid="landing-send-cv">
        <FileUser aria-hidden="true" />
        {label}
      </Link>
    </IfFeature>
  );
}

export function LandingActions({ whatsappMessage }: { whatsappMessage: string }) {
  return (
    <>
      <SendCvButton />
      <WhatsAppButton message={whatsappMessage} />
    </>
  );
}

function SourceLinks({ sources }: { sources?: readonly Source[] }) {
  if (!sources?.length) return null;
  return (
    <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <span>Source{sources.length > 1 ? "s" : ""}:</span>
      {sources.map((s) => (
        <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground">
          {s.label}
          <ExternalLink aria-hidden="true" className="size-3" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ))}
    </p>
  );
}

export async function OpeningsBlock({ id = "openings", heading, intro, openings, emptyTitle, emptyText }: { id?: string; heading: string; intro?: string; openings: Openings; emptyTitle: string; emptyText: string }) {
  const { linkCheck } = await import("../server");
  const [canApply, tradeIcons, linkOn] = await Promise.all([featureOn("site.quick_apply"), featureOn("site.trade_icons_cards"), linkCheck()]);
  const posters = openings.posters.filter((p) => linkOn(p.href));
  const jobs = linkOn("/jobs") ? openings.jobs : [];
  return (
    <Section id={id} labelledBy={`${id}-heading`} tone="white">
      <SectionHeading id={`${id}-heading`} title={heading} intro={intro} />
      {posters.length || jobs.length ? (
        <div className="mt-8 space-y-10" data-testid="landing-openings">
          {posters.length ? <PosterGrid posters={posters} label={heading} priorityCount={0} canApply={canApply} tradeIcons={tradeIcons} /> : null}
          {jobs.length ? (
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {jobs.map((job) => (
                <li key={job.id} className="flex">
                  <JobMiniCard job={job} tradeIcons={tradeIcons} />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        <div className="mt-8 rounded-3xl border border-border bg-surface-subtle p-6 sm:p-8" data-testid="landing-no-openings">
          <p className="font-heading text-lg font-semibold text-foreground">{emptyTitle}</p>
          <p className="mt-2 max-w-2xl text-muted-foreground">{emptyText}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <SendCvButton />
            {linkOn("/requirements") ? (
              <Link href="/requirements" className="inline-flex min-h-12 items-center rounded-full border border-border bg-white px-6 font-semibold hover:bg-surface-subtle">
                See all current requirements
              </Link>
            ) : null}
          </div>
        </div>
      )}
    </Section>
  );
}

export function KeyFactsBlock({ facts, title = "Key facts" }: { facts: readonly Fact[]; title?: string }) {
  if (!facts.length) return null;
  return (
    <section aria-labelledby="key-facts" className="rounded-3xl border border-border bg-white p-6 shadow-card sm:p-8">
      <h2 id="key-facts" className="font-heading text-xl font-semibold text-navy">
        {title}
      </h2>
      <dl className="mt-5 grid gap-y-4">
        {facts.map((f) => (
          <div key={f.label} className="min-w-0">
            <dt className="text-sm font-medium text-muted-foreground">{f.label}</dt>
            <dd className="mt-1 text-foreground">
              {f.value}
              {f.source ? (
                <a href={f.source.url} target="_blank" rel="noopener noreferrer nofollow" className="ms-1.5 inline-flex align-middle text-muted-foreground hover:text-foreground" title={`Source: ${f.source.label}`}>
                  <ExternalLink aria-hidden="true" className="size-3.5" />
                  <span className="sr-only">Source: {f.source.label} (opens in a new tab)</span>
                </a>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function GuideSections({ sections, headingLevel = 2, idPrefix = "guide" }: { sections: readonly ContentSection[]; headingLevel?: 2 | 3; idPrefix?: string }) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  return (
    <div className={headingLevel === 3 ? "space-y-8" : "space-y-10"}>
      {sections.map((s, i) => (
        <section key={s.heading} aria-labelledby={`${idPrefix}-${i}`} className="max-w-3xl">
          <Heading id={`${idPrefix}-${i}`} className={headingLevel === 3 ? "font-heading text-xl font-semibold text-navy" : "font-heading text-2xl font-semibold text-navy"}>
            {s.heading}
          </Heading>
          {s.paragraphs.map((p, j) => (
            <p key={j} className="mt-3 leading-relaxed text-foreground/85">
              {p}
            </p>
          ))}
          {s.bullets?.length ? (
            <ul className="mt-4 list-disc space-y-1.5 ps-5 text-foreground/85">
              {s.bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          ) : null}
          <SourceLinks sources={s.sources} />
        </section>
      ))}
    </div>
  );
}

export function FaqBlock({ faqs, title = "Questions people ask" }: { faqs: readonly FaqItem[]; title?: string }) {
  if (!faqs.length) return null;
  return (
    <section aria-labelledby="landing-faqs" className="max-w-3xl">
      <h2 id="landing-faqs" className="font-heading text-2xl font-semibold text-navy">
        {title}
      </h2>
      <div className="mt-5 divide-y divide-border rounded-3xl border border-border bg-white" data-testid="landing-faqs">
        {faqs.map((f) => (
          <details key={f.question} className="group p-5">
            <summary className="flex cursor-pointer list-none items-start justify-between gap-4 font-semibold text-foreground [&::-webkit-details-marker]:hidden">
              {f.question}
              <ChevronDown aria-hidden="true" className="mt-0.5 size-5 shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            <p className="mt-3 leading-relaxed text-foreground/85">{f.answer}</p>
            {f.source ? <SourceLinks sources={[f.source]} /> : null}
          </details>
        ))}
      </div>
    </section>
  );
}

export function LinkChips({ title, links, testId }: { title: string; links: { href: string; label: string }[]; testId?: string }) {
  if (!links.length) return null;
  return (
    <nav aria-label={title} data-testid={testId}>
      <h2 className="font-heading text-lg font-semibold text-navy">{title}</h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="inline-flex min-h-10 items-center rounded-full border border-border bg-white px-4 text-sm font-medium text-foreground transition-colors hover:border-teal/50 hover:bg-teal-soft">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function OfficialLinks({ links }: { links: readonly Source[] }) {
  if (!links.length) return null;
  return (
    <section aria-labelledby="official-links" className="rounded-3xl border border-border bg-surface-subtle p-6">
      <h2 id="official-links" className="flex items-center gap-2 font-heading text-lg font-semibold text-navy">
        <ShieldCheck aria-hidden="true" className="size-5 text-teal-strong" />
        Official websites
      </h2>
      <ul className="mt-3 space-y-2 text-sm">
        {links.map((l) => (
          <li key={l.url}>
            <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 font-medium text-teal-strong underline-offset-4 hover:underline">
              {l.label}
              <ExternalLink aria-hidden="true" className="size-3.5" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ReviewNote({ reviewedOn }: { reviewedOn: string }) {
  return (
    <p className="flex max-w-3xl items-start gap-2 rounded-2xl bg-surface-subtle p-4 text-sm text-muted-foreground" data-testid="landing-review-note">
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>
        Information checked against the official sources linked on this page on {printDate(reviewedOn)}. Rules change, so always confirm with the official source before you act. This is general information, not legal or immigration advice, and no job or visa is promised. Venkat Sai never charges candidates a placement fee.
      </span>
    </p>
  );
}
