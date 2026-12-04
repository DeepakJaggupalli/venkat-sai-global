import type { Metadata } from "next";

import { PortalHelpPage } from "@/components/help/portal-help-page";
import { requireStaff } from "@/modules/identity/authz";
import { enabledFeatures } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "How to use" };

/** Command Centre guide: only the areas the viewer's role can open, and none whose switch is off. */
export default async function AdminHelpPage() {
  const staff = await requireStaff();
  return <PortalHelpPage portal="admin" permissions={staff.permissions} features={await enabledFeatures()} />;
}
