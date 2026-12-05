import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

/** Checks the switch and the permission before the loading skeleton streams (a real 404 / 403). The page checks again. */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireFeature("ops.returning_workers");
  await requireStaff("candidates.manage");
  return children;
}
