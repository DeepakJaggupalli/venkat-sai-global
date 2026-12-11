import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

/**
 * Checks the switch and the staff member before any loading skeleton streams (a real 404 / 403). The calendar's own
 * skeleton sits in the (index) group, not here, so it never wraps /link, whose layout checks the link switch first.
 * The pages check again.
 */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireFeature("ops.office_calendar");
  await requireStaff();
  return children;
}
