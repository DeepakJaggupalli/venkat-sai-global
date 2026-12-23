import type { ReactNode } from "react";

import { EMIGRATE_FEATURE } from "@/modules/compliance/labels";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

/** Checks the switch and the permission before the loading skeleton streams (a real 404 / 403). The page checks again. */
export default async function EmigratePermissionsLayout({ children }: { children: ReactNode }) {
  await requireFeature(EMIGRATE_FEATURE);
  await requireStaff("requirements.view");
  return children;
}
