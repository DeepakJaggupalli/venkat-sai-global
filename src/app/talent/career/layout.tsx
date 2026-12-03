import type { ReactNode } from "react";

import { requireFeature } from "@/modules/settings/feature-gate";

/** The whole section follows its switch in Settings, Modules ("page not found" while it is off). */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireFeature("talent.career_services");
  return children;
}
