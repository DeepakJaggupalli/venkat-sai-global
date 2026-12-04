import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

/**
 * Authorises before the list's loading skeleton streams, so a missing permission answers with a real 403 and a
 * switched-off feature with a real 404 (a check thrown inside the page would arrive after a 200 status). The page
 * still checks for itself. /new has no skeleton, so its own checks answer directly.
 */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireStaff(["orgs.view", "candidates.manage"], "any");
  await requireFeature("ops.employer_watch");
  return children;
}
