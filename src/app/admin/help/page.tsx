import type { Metadata } from "next";

import { PortalHelpPage } from "@/components/help/portal-help-page";
import { AreaSwitchedOff } from "@/components/switched-off/area-switched-off";
import { requireStaff } from "@/modules/identity/authz";
import { enabledFeatures } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "How to use" };

/** Command Centre guide: only the areas the viewer's role can open, and none whose switch is off (the notice while admin.help is off). */
export default async function AdminHelpPage() {
  const staff = await requireStaff();
  const features = await enabledFeatures();
  if (!features.has("admin.help")) return <AreaSwitchedOff feature="admin.help" />;
  return <PortalHelpPage portal="admin" permissions={staff.permissions} features={features} />;
}
