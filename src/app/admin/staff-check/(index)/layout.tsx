import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

/**
 * Authorises before the loading skeleton streams, so a missing permission answers with a real 403 (a check thrown
 * inside the page would arrive after a 200 status). The pages still check for themselves. /new has no skeleton, so
 * its own check answers directly. Page not found while site.staff_check is off.
 */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireStaff("users.view");
  await requireFeature("site.staff_check");
  return children;
}
