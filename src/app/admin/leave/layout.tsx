import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { LEAVE_FEATURE } from "@/modules/staff-attendance/labels";

/** Checks the switch and the staff session before the loading skeleton streams (a real 404). The page checks again. */
export default async function LeaveLayout({ children }: { children: ReactNode }) {
  await requireFeature(LEAVE_FEATURE);
  await requireStaff();
  return children;
}
