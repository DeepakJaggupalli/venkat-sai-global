import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { REQUIREMENT_COSTS_FEATURE, REQUIREMENT_COSTS_READ } from "@/modules/requirement-costs/rules";
import { requireFeature } from "@/modules/settings/feature-gate";

/**
 * Authorises before the loading skeleton streams, so a missing permission answers with a real 403 and a switched-off
 * feature with a real 404. Pages, the export and actions still check for themselves.
 */
export default async function ProfitLayout({ children }: { children: ReactNode }) {
  await requireStaff(REQUIREMENT_COSTS_READ);
  await requireFeature(REQUIREMENT_COSTS_FEATURE);
  return children;
}
