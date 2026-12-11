import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

/**
 * Checks both calendar switches before the link page's skeleton streams, so a switched-off link page answers with a
 * real 404 (a check thrown inside the page would arrive after a 200 status). The page checks again.
 */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireFeature("ops.office_calendar", "ops.office_calendar_feed");
  await requireStaff();
  return children;
}
