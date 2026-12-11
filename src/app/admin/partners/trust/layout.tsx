import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

/**
 * Authorises before the trust pages' own loading skeletons stream, so a missing permission or a switched-off feature
 * shows the access or not-found page straight away instead of a skeleton first. The HTTP status is still 200: the
 * Partners section's loading.tsx streams above this layout. The pages still check for themselves.
 */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireStaff(["partners.view", "partners.manage"], "any");
  await requireFeature("ops.partner_trust");
  return children;
}
