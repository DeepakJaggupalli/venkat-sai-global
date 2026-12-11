import { ArrowRight, ExternalLink, Info, ShieldAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { intlLocale, splitAround } from "@/components/public/marketing-i18n";
import { formatDate } from "@/lib/format";
import type { PracticeLocale } from "@/modules/practice-tests/locales";
import type { PrepGuideLabels, PrepGuideText, PrepLinkKey, PrepSectionLayout, PrepSectionText } from "@/modules/prep-guide/types";
import type { Source } from "@/modules/seo-landing/types";

/**
 * The body of the interview and trade test guide (/prepare): one section per layout entry, in the page language.
 * Synchronous and pure (no switch or database reads): the page passes the links already filtered by their switches,
 * so a missing key simply leaves its link out. Everything is visible (no accordions), so the page prints whole.
 */

/** Hrefs of the links whose page is switched on; an absent key hides that link. */
export type PrepGuideLinks = Readonly<Partial<Record<PrepLinkKey, string>>>;

const BODY = "leading-relaxed text-foreground/85";
const TEXT_LINK = "inline-flex min-h-11 items-center gap-1.5 font-semibold text-teal-strong underline-offset-4 hover:underline";

function Paragraphs({ texts }: { texts: readonly string[] }) {
  return texts.map((p) => (
    <p key={p} className={`mt-3 ${BODY}`}>
      {p}
    </p>
  ));
}

function Bullets({ items }: { items: readonly string[] }) {
  return (
    <ul className={`mt-4 list-disc space-y-1.5 ps-5 ${BODY}`}>
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

/** Numbered steps: the number circles are decoration (the list is already ordered for screen readers). */
function Steps({ items }: { items: readonly string[] }) {
  return (
    <ol className="mt-4 space-y-3">
      {items.map((item, i) => (
        <li key={item} className="flex gap-3">
          <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-semibold text-white">
            {i + 1}
          </span>
          <span className={BODY}>{item}</span>
        </li>
      ))}
    </ol>
  );
}

/** Tick boxes to print and fill in by hand. */
function Checklist({ items }: { items: readonly string[] }) {
  return (
    <ul role="list" className="mt-4 space-y-2.5" data-testid="prep-checklist">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-3">
          <span aria-hidden="true" className="mt-1 size-4 shrink-0 rounded-sm border-2 border-foreground/60" />
          <span className={BODY}>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function QaCards({ section, labels }: { section: PrepSectionText; labels: PrepGuideLabels }) {
  return (
    <div className="mt-5 space-y-3">
      {(section.qa ?? []).map((qa) => (
        <div key={qa.question} className="rounded-2xl border border-border bg-white p-5" data-prep-card="">
          <h3 className="font-heading text-lg font-semibold text-foreground">{qa.question}</h3>
          <p className={`mt-2 ${BODY}`}>
            <strong className="font-semibold text-foreground">{labels.honestAnswer}:</strong> {qa.answer}
          </p>
        </div>
      ))}
    </div>
  );
}

function SourceLinks({ sources, labels }: { sources: readonly Source[]; labels: PrepGuideLabels }) {
  if (!sources.length) return null;
  return (
    <p className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground" data-testid="prep-sources">
      <span>{sources.length > 1 ? labels.sources : labels.source}</span>
      {sources.map((s) => (
        <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground">
          {/* Official names stay in English on every language version. */}
          <span lang="en">{s.label}</span>
          <ExternalLink aria-hidden="true" className="size-3" />
          <span className="sr-only"> {labels.newTab}</span>
        </a>
      ))}
    </p>
  );
}

function SectionLinks({ keys, links, labels }: { keys: readonly PrepLinkKey[]; links: PrepGuideLinks; labels: PrepGuideLabels }) {
  const shown = keys.flatMap((key) => {
    const href = links[key];
    return href ? [{ key, href }] : [];
  });
  if (!shown.length) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-x-6">
      {shown.map((l) => (
        <li key={l.key}>
          <Link href={l.href} className={TEXT_LINK}>
            {labels.links[l.key]}
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function SectionItems({ layout, section, labels }: { layout: PrepSectionLayout; section: PrepSectionText; labels: PrepGuideLabels }): ReactNode {
  switch (layout.style) {
    case "steps":
      return <Steps items={section.items} />;
    case "checklist":
      return <Checklist items={section.items} />;
    case "qa":
      return (
        <>
          <QaCards section={section} labels={labels} />
          {section.itemsHeading ? <h3 className="mt-6 font-heading text-lg font-semibold text-foreground">{section.itemsHeading}</h3> : null}
          <Bullets items={section.items} />
        </>
      );
    default:
      return <Bullets items={section.items} />;
  }
}

function GuideSection({ layout, section, labels, links }: { layout: PrepSectionLayout; section: PrepSectionText; labels: PrepGuideLabels; links: PrepGuideLinks }) {
  const headingId = `prep-${layout.id}`;
  const warning = layout.style === "warning";
  return (
    <section
      aria-labelledby={headingId}
      className={warning ? "max-w-3xl rounded-3xl border border-warning/40 bg-white p-6 sm:p-8" : "max-w-3xl"}
      data-testid="prep-section"
      data-section={layout.id}
    >
      <h2 id={headingId} className="flex scroll-mt-24 items-center gap-2 font-heading text-2xl font-semibold text-navy">
        {warning ? <ShieldAlert aria-hidden="true" className="size-6 shrink-0 text-warning" /> : null}
        {section.heading}
      </h2>
      <Paragraphs texts={section.paragraphs} />
      <SectionItems layout={layout} section={section} labels={labels} />
      {section.note ? <p className={`mt-4 rounded-2xl border border-border bg-white p-4 text-sm ${BODY}`}>{section.note}</p> : null}
      <SourceLinks sources={layout.sources} labels={labels} />
      <SectionLinks keys={layout.links} links={links} labels={labels} />
    </section>
  );
}

export function PrepGuideBody({ text, layout, links }: { text: PrepGuideText; layout: readonly PrepSectionLayout[]; links: PrepGuideLinks }) {
  return (
    <div className="space-y-12">
      {layout.map((l) => (
        <GuideSection key={l.id} layout={l} section={text.sections[l.id]} labels={text.labels} links={links} />
      ))}
    </div>
  );
}

/** When the official statements were checked, in the page language. `text` holds "{date}". */
export function PrepReviewNote({ text, reviewedOn, locale }: { text: string; reviewedOn: string; locale: PracticeLocale }) {
  const [before, after] = splitAround(text, "date");
  return (
    <p className="flex max-w-3xl items-start gap-2 rounded-2xl border border-border bg-white p-4 text-sm text-muted-foreground" data-testid="prep-review-note">
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>
        {before}
        {/* A date-only value: formatted in UTC so it never shifts a day. */}
        <time dateTime={reviewedOn}>{formatDate(reviewedOn, { locale: intlLocale(locale), timeZone: "UTC" })}</time>
        {after}
      </span>
    </p>
  );
}
