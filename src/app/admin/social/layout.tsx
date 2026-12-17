import type { ReactNode } from "react";

import { LinkTabs } from "@/components/shared/link-tabs";
import type { FeatureKey } from "@/config/features";
import type { PlatformPermission } from "@/config/permissions";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { SOCIAL_PATHS } from "@/modules/social/rules";
import { enabledFeatures } from "@/modules/settings/feature-gate";

/** Post everywhere sections. A tab shows only when its switch is on and the viewer may open it; every page checks again. */
const TABS: { href: string; label: string; permission: PlatformPermission; feature: FeatureKey; match?: "exact" | "prefix" }[] = [
  { href: SOCIAL_PATHS.log, label: "Posted to", permission: "content.view", feature: "social.posting", match: "exact" },
  { href: SOCIAL_PATHS.accounts, label: "Accounts", permission: "settings.view", feature: "social.posting", match: "prefix" },
  { href: SOCIAL_PATHS.captions, label: "Captions", permission: "settings.view", feature: "social.posting", match: "prefix" },
  { href: SOCIAL_PATHS.defaults, label: "Defaults", permission: "settings.view", feature: "social.posting", match: "prefix" },
  { href: SOCIAL_PATHS.shareKit, label: "Share kit sites", permission: "settings.view", feature: "social.share_kit", match: "prefix" },
];

/**
 * Post everywhere area of the Command Centre. The share kit sites page follows its own switch (social.share_kit), so
 * this layout checks the staff permission only; each page checks its switch.
 */
export default async function SocialLayout({ children }: { children: ReactNode }) {
  const staff = await requireStaff(["content.view", "settings.view"], "any");
  const on = await enabledFeatures();
  const items = TABS.filter((tab) => on.has(tab.feature) && staffCan(staff, tab.permission));
  return (
    <div className="space-y-6">
      {items.length > 1 ? <LinkTabs label="Post everywhere sections" items={items.map(({ href, label, match }) => ({ href, label, match }))} /> : null}
      {children}
    </div>
  );
}
