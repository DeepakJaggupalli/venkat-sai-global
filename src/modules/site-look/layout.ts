/**
 * Homepage section order and visibility (client-safe, pure). These are the RENDERED homepage blocks between the
 * destination rails and the closing band (`blocks` in src/app/(public)/page.tsx). The hero, the latest
 * requirements, the banners, the rails, the closing call to action and the contact band stay where they are.
 *
 * The saved layout only orders and hides: a block still needs its switch (Settings, Modules), its CMS section
 * (Content > Homepage, where it has one) and something to show. It never brings back a block those hide.
 */
import type { HomeLayoutSetting } from "@/config/settings";
import type { FeatureKey } from "@/config/features";
import type { HomepageSectionKey } from "@/modules/content/collections";

export type HomeBlockInfo = {
  key: string;
  label: string;
  /** CMS homepage sections the block follows (hidden there = hidden here; several = shown while any is shown). */
  cms: readonly HomepageSectionKey[];
  /** Switches the block follows (off = not shown; several = shown while any is on). */
  features: readonly FeatureKey[];
  /** The block shows only when there is something in it (approved reviews, published entries, open jobs…). */
  needsContent: boolean;
};

/** Every homepage block, in the standard order (the order of the page with this control switched off). */
export const HOME_BLOCKS = [
  { key: "path_finder", label: "Who are you? (where to start)", cms: [], features: ["site.home_path_finder"], needsContent: false },
  { key: "services", label: "What we do (services)", cms: ["services"], features: ["content.services"], needsContent: false },
  { key: "manpower", label: "Manpower supply", cms: [], features: ["site.home_manpower"], needsContent: false },
  { key: "candidates", label: "How it works (for candidates)", cms: ["candidates"], features: [], needsContent: false },
  { key: "training", label: "Training and trade tests", cms: [], features: ["site.home_training"], needsContent: false },
  { key: "worker_reviews", label: "Reviews from placed workers", cms: [], features: ["site.worker_reviews"], needsContent: true },
  { key: "metrics", label: "Credibility figures", cms: ["metrics"], features: ["site.public_metrics"], needsContent: true },
  { key: "opportunities", label: "Opportunities (jobs, internships, training)", cms: ["opportunities"], features: ["site.job_board", "talent.training"], needsContent: true },
  { key: "employers", label: "For employers", cms: ["employers"], features: [], needsContent: false },
  { key: "about", label: "About Venkat Sai", cms: ["about"], features: [], needsContent: false },
  { key: "industries", label: "Industries", cms: ["industries"], features: ["content.industries"], needsContent: true },
  { key: "success_stories", label: "Success stories", cms: ["success_stories"], features: ["content.success_stories"], needsContent: true },
  { key: "news", label: "Latest news", cms: ["news"], features: ["content.news"], needsContent: true },
  { key: "audiences", label: "For recruitment partners and institutions", cms: ["partners", "institutions"], features: ["site.partners_page", "site.institutions_page"], needsContent: false },
  { key: "faq", label: "Frequently asked questions", cms: [], features: ["content.faqs"], needsContent: true },
] as const satisfies readonly HomeBlockInfo[];

export type HomeBlockKey = (typeof HOME_BLOCKS)[number]["key"];

export const HOME_BLOCK_KEYS = HOME_BLOCKS.map((b) => b.key) as [HomeBlockKey, ...HomeBlockKey[]];

export function isHomeBlockKey(value: unknown): value is HomeBlockKey {
  return typeof value === "string" && (HOME_BLOCK_KEYS as readonly string[]).includes(value);
}

/** Known keys only, each once (a hand-edited or older saved value never breaks the homepage). */
function cleanKeys(value: unknown): HomeBlockKey[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(isHomeBlockKey))];
}

/** The saved layout made safe: known keys, no duplicates. */
export function normalizeHomeLayout(value: unknown): HomeLayoutSetting {
  const raw = value && typeof value === "object" ? (value as { order?: unknown; hidden?: unknown }) : {};
  return { order: cleanKeys(raw.order), hidden: cleanKeys(raw.hidden) };
}

/** The full list for the admin form: saved order first, then any block it does not list, in the standard order. */
export function homeLayoutRows(layout: HomeLayoutSetting): { key: HomeBlockKey; shown: boolean }[] {
  const clean = normalizeHomeLayout(layout);
  const order = [...(clean.order as HomeBlockKey[]), ...HOME_BLOCK_KEYS.filter((k) => !clean.order.includes(k))];
  const hidden = new Set(clean.hidden);
  return order.map((key) => ({ key, shown: !hidden.has(key) }));
}

/**
 * Orders and filters the homepage blocks IN PLACE: blocks in `hidden` are dropped; blocks in `order` come first in
 * that order; any other block follows, known ones in the standard order and unknown ones as they were.
 * An empty `order` keeps the page's own order (only hiding applies).
 */
export function arrangeHomeBlocks<T extends { key: string }>(blocks: T[], setting: HomeLayoutSetting): void {
  const layout = normalizeHomeLayout(setting);
  const hidden = new Set<string>(layout.hidden);
  const kept = blocks.filter((b) => !hidden.has(b.key));
  if (layout.order.length) {
    const rank = new Map<string, number>(layout.order.map((key, i) => [key, i]));
    const standard = new Map<string, number>(HOME_BLOCK_KEYS.map((key, i) => [key, i]));
    const position = new Map<T, number>(kept.map((b, i) => [b, i]));
    const sortKey = (b: T): [number, number] => {
      const saved = rank.get(b.key);
      if (saved !== undefined) return [0, saved];
      const std = standard.get(b.key);
      return std !== undefined ? [1, std] : [2, position.get(b) ?? 0];
    };
    kept.sort((a, b) => {
      const [ta, ia] = sortKey(a);
      const [tb, ib] = sortKey(b);
      return ta - tb || ia - ib;
    });
  }
  blocks.splice(0, blocks.length, ...kept);
}
