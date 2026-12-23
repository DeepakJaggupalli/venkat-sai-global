import type { TitledItem } from "@/components/public/blocks";
import type { LandingCopy, LandingCta, LandingLabels } from "@/components/public/landing";

/**
 * The body text of the audience landing pages as flat text keys (client-safe: no server imports). Each page keeps its
 * `LandingCopy` in src/content/page-text; `flattenLandingCopy` records that text as the "original" of the page's
 * body scope, and `applyLandingText` / `applySectionText` put the staff overrides back in. Hrefs, ids, icons and
 * photos are never text keys. Numbering starts at 1.
 */

/** A text lookup of one body scope: the visitor's override, else the English override, else the original. */
export type TextLookup = (key: string) => string;

type LabelName = Exclude<keyof LandingLabels, "step">;

/** The English section labels LandingPage shows when a page does not set its own. */
export const LANDING_LABEL_DEFAULTS: Readonly<Record<LabelName, string>> = {
  whyUs: "Why Venkat Sai",
  whoCanJoin: "Who can join",
  howItWorks: "How it works",
  questions: "Questions",
  faqTitle: "Frequently asked questions",
  stepOf: "Step {n} of {total}",
  next: "Next",
  back: "Back",
  pause: "Pause",
  play: "Play",
  ready: "That's it. You're ready to start.",
  walkHint: "Tap any step to see what happens",
  tourEyebrow: "Look inside",
  tourTitle: "Take a quick tour of your portal",
  tourIntro: "Click each area to see what it does and exactly how to use it. This is the portal you get after you sign up.",
  tourExplored: "You have explored {n} of {total} areas",
  tourHowTo: "How to use it",
  tourAllDone: "You have seen the whole portal. Ready when you are!",
  tourClickHint: "Click any area",
  tourPreview: "Preview",
  tourLinks: "In the menu:",
  fitHint: "Tap everything that describes you",
  fitNone: "Pick at least one to check if this is for you.",
  fitYes: "Great, this is for you. Let's get you started!",
  readyPrompt: "Ready to start?",
  stepsBadge: "{n} simple steps to start",
};

const LABEL_NAMES = Object.keys(LANDING_LABEL_DEFAULTS) as LabelName[];

/** A page's own section below the landing template (heading, optional cards and button labels). */
export type PageSection = { eyebrow?: string; title?: string; intro?: string; items?: readonly TitledItem[]; buttons?: readonly string[] };
export type PageSections = Readonly<Record<string, PageSection>>;

type Put = (key: string, value: string | null | undefined) => void;

function putItems(put: Put, prefix: string, items: readonly TitledItem[] | undefined): void {
  items?.forEach((item, i) => {
    put(`${prefix}.${i + 1}.title`, item.title);
    put(`${prefix}.${i + 1}.description`, item.description);
  });
}

function putSection(put: Put, prefix: string, part: { title?: string; intro?: string; items?: readonly TitledItem[] } | undefined): void {
  if (!part) return;
  put(`${prefix}.title`, part.title);
  put(`${prefix}.intro`, part.intro);
  putItems(put, prefix, part.items);
}

/** The flat English text of a landing page and its own sections, in page order (the admin editor follows it). */
export function flattenLandingCopy(copy: LandingCopy, sections: PageSections = {}): Record<string, string> {
  const out: Record<string, string> = {};
  const put: Put = (key, value) => {
    if (value?.trim()) out[key] = value;
  };
  put("hero.eyebrow", copy.eyebrow);
  put("hero.title", copy.title);
  put("hero.intro", copy.intro);
  put("primary.label", copy.primary.label);
  put("secondary.label", copy.secondary?.label);
  copy.highlights?.forEach((h, i) => put(`highlights.${i + 1}`, h));
  putSection(put, "steps", copy.steps);
  putSection(put, "benefits", copy.benefits);
  if (copy.eligible) {
    put("eligible.title", copy.eligible.title);
    put("eligible.intro", copy.eligible.intro);
    copy.eligible.items.forEach((item, i) => put(`eligible.${i + 1}`, item));
  }
  for (const [id, section] of Object.entries(sections)) {
    put(`section.${id}.eyebrow`, section.eyebrow);
    putSection(put, `section.${id}`, section);
    section.buttons?.forEach((label, i) => put(`section.${id}.button.${i + 1}`, label));
  }
  put("cta.heading", copy.cta.heading);
  put("cta.body", copy.cta.body);
  put("cta.primary.label", copy.cta.primary.label);
  put("cta.secondary.label", copy.cta.secondary?.label);
  for (const name of LABEL_NAMES) put(`labels.${name}`, copy.labels?.[name] ?? LANDING_LABEL_DEFAULTS[name]);
  put("breadcrumb", copy.breadcrumbs.at(-1)?.label);
  return out;
}

/** A text with its override; the code text when the lookup has none (so a missing key never blanks the page). */
function textOf(tx: TextLookup, key: string, value: string): string {
  return tx(key) || value;
}

function optional(tx: TextLookup, key: string, value: string | undefined): string | undefined {
  return value === undefined ? undefined : textOf(tx, key, value);
}

function itemsOf<T extends TitledItem>(tx: TextLookup, prefix: string, items: readonly T[]): T[] {
  return items.map((item, i) => ({
    ...item,
    title: item.title ? textOf(tx, `${prefix}.${i + 1}.title`, item.title) : item.title,
    description: item.description ? textOf(tx, `${prefix}.${i + 1}.description`, item.description) : item.description,
  }));
}

function ctaOf(tx: TextLookup, key: string, cta: LandingCta): LandingCta {
  return { ...cta, label: textOf(tx, key, cta.label) };
}

/** The landing copy with the overrides of its body scope. Off or no override: the copy, text for text. */
export function applyLandingText(copy: LandingCopy, tx: TextLookup): LandingCopy {
  const last = copy.breadcrumbs.length - 1;
  const labels: LandingLabels = { ...copy.labels };
  for (const name of LABEL_NAMES) labels[name] = textOf(tx, `labels.${name}`, copy.labels?.[name] ?? LANDING_LABEL_DEFAULTS[name]);
  return {
    ...copy,
    breadcrumbs: copy.breadcrumbs.map((crumb, i) => (i === last ? { ...crumb, label: textOf(tx, "breadcrumb", crumb.label) } : crumb)),
    eyebrow: textOf(tx, "hero.eyebrow", copy.eyebrow),
    title: textOf(tx, "hero.title", copy.title),
    intro: textOf(tx, "hero.intro", copy.intro),
    primary: ctaOf(tx, "primary.label", copy.primary),
    secondary: copy.secondary ? ctaOf(tx, "secondary.label", copy.secondary) : undefined,
    highlights: copy.highlights?.map((h, i) => textOf(tx, `highlights.${i + 1}`, h)),
    benefits: { title: textOf(tx, "benefits.title", copy.benefits.title), intro: optional(tx, "benefits.intro", copy.benefits.intro), items: itemsOf(tx, "benefits", copy.benefits.items) },
    eligible: copy.eligible
      ? {
          title: textOf(tx, "eligible.title", copy.eligible.title),
          intro: optional(tx, "eligible.intro", copy.eligible.intro),
          items: copy.eligible.items.map((item, i) => textOf(tx, `eligible.${i + 1}`, item)),
        }
      : undefined,
    steps: { title: textOf(tx, "steps.title", copy.steps.title), intro: optional(tx, "steps.intro", copy.steps.intro), items: itemsOf(tx, "steps", copy.steps.items) },
    cta: {
      heading: textOf(tx, "cta.heading", copy.cta.heading),
      body: textOf(tx, "cta.body", copy.cta.body),
      primary: ctaOf(tx, "cta.primary.label", copy.cta.primary),
      secondary: copy.cta.secondary ? ctaOf(tx, "cta.secondary.label", copy.cta.secondary) : undefined,
    },
    labels,
  };
}

/** A page's own sections with the overrides of its body scope (same shape as given). */
export function applySectionText<S extends PageSections>(sections: S, tx: TextLookup): S {
  const out: Record<string, PageSection> = {};
  for (const [id, section] of Object.entries(sections)) {
    const prefix = `section.${id}`;
    out[id] = {
      ...section,
      eyebrow: optional(tx, `${prefix}.eyebrow`, section.eyebrow),
      title: optional(tx, `${prefix}.title`, section.title),
      intro: optional(tx, `${prefix}.intro`, section.intro),
      items: section.items ? itemsOf(tx, prefix, section.items) : undefined,
      buttons: section.buttons?.map((label, i) => textOf(tx, `${prefix}.button.${i + 1}`, label)),
    };
  }
  return out as S;
}
