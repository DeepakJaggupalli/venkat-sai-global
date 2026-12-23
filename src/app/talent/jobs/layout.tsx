import type { ReactNode } from "react";

import { TalentSwitchedOff } from "@/components/switched-off/talent-switched-off";
import { featureOff } from "@/modules/settings/feature-gate";

/** Find jobs (list and job pages) shows the switched-off notice while talent.find_jobs is off. Pages still authorise themselves. */
export default async function Layout({ children }: { children: ReactNode }) {
  if (await featureOff("talent.find_jobs")) return <TalentSwitchedOff />;
  return children;
}
