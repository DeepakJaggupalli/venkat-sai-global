import type { Metadata } from "next";

import { PortalHelpPage } from "@/components/help/portal-help-page";
import { requireOrgMember } from "@/modules/identity/authz";
import { enabledFeatures } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "How to use" };

/** Partner Portal guide: only the areas the member's role can open and that are switched on. */
export default async function RecruiterHelpPage() {
  const ctx = await requireOrgMember("recruitment_partner");
  return <PortalHelpPage portal="recruiter" permissions={ctx.permissions} features={await enabledFeatures()} />;
}
