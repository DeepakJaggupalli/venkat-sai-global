import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

/**
 * Authorises before the loading skeletons stream, so a missing permission answers with a real 403 and a switched-off
 * feature with a real 404 (a check thrown inside a page would arrive after a 200 status). Each page checks again.
 */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireStaff(["orgs.view", "candidates.manage"], "any");
  await requireFeature("ops.employer_scorecard");
  return children;
}
