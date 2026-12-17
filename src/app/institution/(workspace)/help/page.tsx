import type { Metadata } from "next";

import { PortalHelpPage } from "@/components/help/portal-help-page";
import { requireOrgMember } from "@/modules/identity/authz";
import { enabledFeatures } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "How to use" };

/** Institution Portal guide: only the areas the member's role can open and that are switched on. */
export default async function InstitutionHelpPage() {
  const ctx = await requireOrgMember("institution");
  return <PortalHelpPage portal="institution" permissions={ctx.permissions} features={await enabledFeatures()} />;
}
