import type { ReactNode } from "react";

import { TalentSwitchedOff } from "@/components/switched-off/talent-switched-off";
import { featureOff } from "@/modules/settings/feature-gate";

/** The apply pages show the switched-off notice while talent.apply is off (applications already sent are kept). Pages still authorise themselves. */
export default async function Layout({ children }: { children: ReactNode }) {
  if (await featureOff("talent.apply")) return <TalentSwitchedOff />;
  return children;
}
