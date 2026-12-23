import type { ReactNode } from "react";

import { AreaSwitchedOff } from "@/components/switched-off/area-switched-off";
import { featureOff } from "@/modules/settings/feature-gate";

/** Billing shows the switched-off notice while partner.billing is off (invoices are kept). Pages still authorise themselves. */
export default async function Layout({ children }: { children: ReactNode }) {
  if (await featureOff("partner.billing")) return <AreaSwitchedOff feature="partner.billing" portalHome="/recruiter" />;
  return children;
}
