import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

/** Authorises before the loading skeleton streams, so a missing permission answers with a real 403. Pages check again. */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireStaff("recruitment.mobilisation");
  await requireFeature("ops.worker_welfare");
  return children;
}
