import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

/** Authorises before the loading skeleton streams, so a switched-off page answers with a real 404. The page checks again. */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireStaff();
  await requireFeature("admin.global_search");
  return children;
}
