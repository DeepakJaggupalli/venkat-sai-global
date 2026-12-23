import { featureForPath } from "@/config/feature-paths";
import type { FeatureKey } from "@/config/features";
import { NAVIGATION } from "@/config/navigation";

/**
 * Which switches (Settings, Modules) a People Portal link depends on, so a switched-off page never leaves a link that
 * leads to "page not found" (home cards and buttons, notification links, the "How to use" steps). Client-safe.
 *
 * /talent paths: the pages below (not in the menu, or needing more than one switch), else the menu item's `feature`
 * (src/config/navigation.ts). Public paths: `featureForPath`. Anything else (profile, applications, support,
 * privacy, account pages) is always available.
 */
const TALENT_PAGES: readonly (readonly [prefix: string, keys: readonly FeatureKey[]])[] = [
  ["/talent/certificates", ["talent.certificates", "documents.enabled"]],
  ["/talent/refer", ["site.referrals", "talent.refer_friend"]],
  ["/talent/training/tests", ["talent.training", "training.online_tests"]],
  ["/talent/need-help", ["ops.help_requests"]],
  ["/talent/document-requests", ["ops.document_requests"]],
  ["/talent/travel", ["ops.travel_documents"]],
  ["/talent/family", ["ops.worker_checkins", "ops.family_contacts"]],
  ["/talent/next-job", ["ops.returning_workers"]],
  ["/talent/apply", ["talent.apply"]],
];

function under(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

const TALENT_MENU: readonly (readonly [prefix: string, key: FeatureKey])[] = NAVIGATION.talent.flatMap((section) =>
  section.items.flatMap((item) => (item.feature ? [[item.href, item.feature] as const] : [])),
);

/** The switches a link needs (empty: always available). Query strings and #fragments are ignored. */
export function linkFeatures(href: string | null | undefined): FeatureKey[] {
  if (!href || !href.startsWith("/")) return [];
  const path = href.split(/[?#]/)[0]!;
  if (!under(path, "/talent")) {
    const key = featureForPath(path);
    return key ? [key] : [];
  }
  const page = TALENT_PAGES.find(([prefix]) => under(path, prefix));
  if (page) return [...page[1]];
  const menu = TALENT_MENU.filter(([prefix]) => under(path, prefix)).sort((a, b) => b[0].length - a[0].length)[0];
  return menu ? [menu[1]] : [];
}

/** True while every switch the link needs is on. */
export function talentLinkOn(on: ReadonlySet<FeatureKey>, href: string | null | undefined): boolean {
  return linkFeatures(href).every((key) => on.has(key));
}
