import type { ReactNode } from "react";

import { LinkTabs } from "@/components/shared/link-tabs";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { COMMERCIAL_AREA_PERMISSIONS, commercialNav } from "./_lib/nav";

/**
 * Revenue administration area of the Command Centre. Section tabs follow the viewer's permissions and the feature
 * switches; every page and action still authorises itself.
 */
export default async function CommercialLayout({ children }: { children: ReactNode }) {
  const staff = await requireStaff(COMMERCIAL_AREA_PERMISSIONS, "any");
  const on = await enabledFeatures();
  const items = commercialNav.filter((item) => staffCan(staff, item.permission) && (!item.feature || on.has(item.feature)));
  return (
    <div className="space-y-6">
      <LinkTabs items={items.map(({ href, label, match }) => ({ href, label, match }))} label="Revenue and billing sections" />
      {children}
    </div>
  );
}
