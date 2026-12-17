import type { ReactNode } from "react";

import { CALLBACK_PERMISSION } from "@/modules/callbacks/rules";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

/** Checks the switch and the permission before the loading skeleton streams (a real 404 / 403). Each page checks again. */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireFeature("site.callbacks");
  await requireStaff(CALLBACK_PERMISSION);
  return children;
}
