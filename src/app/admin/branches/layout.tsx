import type { ReactNode } from "react";

import { BRANCHES_FEATURE } from "@/modules/branches/labels";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

/**
 * Checks staff and the switch before the loading skeleton streams, so a switched-off ops.branches answers with a real
 * 404. Each page checks its own permission (settings.view, settings.manage or dashboard.view); actions check again.
 */
export default async function BranchesLayout({ children }: { children: ReactNode }) {
  await requireStaff();
  await requireFeature(BRANCHES_FEATURE);
  return children;
}
