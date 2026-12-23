import type { ReactNode } from "react";

import { AreaSwitchedOff } from "@/components/switched-off/area-switched-off";
import { featureOff } from "@/modules/settings/feature-gate";

/** Billing shows the switched-off notice while institution.billing is off (invoices are kept). Pages still authorise themselves. */
export default async function Layout({ children }: { children: ReactNode }) {
  if (await featureOff("institution.billing")) return <AreaSwitchedOff feature="institution.billing" portalHome="/institution" />;
  return children;
}
