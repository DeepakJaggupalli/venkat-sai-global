import type { ReactNode } from "react";

import { requestedEmployerPortal } from "@/components/layout/employer-portal";
import { AreaSwitchedOff } from "@/components/switched-off/area-switched-off";
import { featureOff } from "@/modules/settings/feature-gate";

/** Billing (/employer/billing and /agency/billing) shows the switched-off notice while employer.billing is off (invoices are kept). Pages still authorise themselves. */
export default async function Layout({ children }: { children: ReactNode }) {
  if (await featureOff("employer.billing")) return <AreaSwitchedOff feature="employer.billing" portalHome={`/${await requestedEmployerPortal()}`} />;
  return children;
}
