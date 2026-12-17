import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { OFFICE_EXPENSES_FEATURE, OFFICE_EXPENSES_PERMISSION } from "@/modules/office-expenses/rules";
import { requireFeature } from "@/modules/settings/feature-gate";

/**
 * Authorises before the loading skeleton streams, so a missing permission answers with a real 403 and a switched-off
 * book with a real 404. The page, the export route and the actions still check for themselves.
 */
export default async function OfficeExpensesLayout({ children }: { children: ReactNode }) {
  await requireStaff(OFFICE_EXPENSES_PERMISSION);
  await requireFeature(OFFICE_EXPENSES_FEATURE);
  return children;
}
