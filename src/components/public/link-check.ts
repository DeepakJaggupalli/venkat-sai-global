import { featureForPath } from "@/config/feature-paths";
import type { FeatureKey } from "@/config/features";

/**
 * Whether a public link may be shown on this request (client-safe). A link to a page whose switch is off in
 * Settings, Modules (see featureForPath) is hidden, so a switched-off feature never leaves a link to "page not found".
 * Pages build one per request with `linkCheck()` (components/public/server.ts) and pass it to the sections.
 */
export type LinkCheck = (href: string) => boolean;

/** Every link allowed (the default of the shared sections, so they render unchanged in tests). */
export const ANY_LINK: LinkCheck = () => true;

export function linkCheckFor(on: ReadonlySet<FeatureKey>): LinkCheck {
  return (href) => {
    const key = featureForPath(href);
    return !key || on.has(key);
  };
}
