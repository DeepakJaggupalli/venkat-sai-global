import type { Metadata } from "next";

import { PortalHelpPage } from "@/components/help/portal-help-page";
import { requireUser } from "@/modules/identity/session";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "How to use" };

/**
 * People Portal guide. Any signed-in person may read it (no candidate data is shown), so it does not send
 * people through onboarding first. Sections about a switched-off feature are left out; the whole guide follows
 * its own switch (portals.how_to_use).
 */
export default async function TalentHelpPage() {
  await requireUser();
  await requireFeature("portals.how_to_use");
  return <PortalHelpPage portal="talent" permissions={null} features={await enabledFeatures()} />;
}
