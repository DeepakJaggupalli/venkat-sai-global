import type { ReactNode } from "react";

import { AreaSwitchedOff } from "@/components/switched-off/area-switched-off";
import { featureOff } from "@/modules/settings/feature-gate";

/** Every page of this Command Centre area shows the switched-off notice while admin.partners is off (data is kept). Pages still authorise themselves. */
export default async function Layout({ children }: { children: ReactNode }) {
  if (await featureOff("admin.partners")) return <AreaSwitchedOff feature="admin.partners" />;
  return children;
}
