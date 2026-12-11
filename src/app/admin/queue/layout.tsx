import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { QUEUE_PERMISSION } from "@/modules/walkin-queue/schemas";

/**
 * Checks the switch and the staff member before any loading skeleton streams (a real 404 / 403). The list's skeleton
 * sits in the (index) group so it never wraps the desk or the poster. The pages check again.
 */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireFeature("ops.walkin_queue");
  await requireStaff(QUEUE_PERMISSION);
  return children;
}
