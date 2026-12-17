import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

/** Certificates and letters hold personal details: training.certificates before anything streams. Pages check again. */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireStaff("training.certificates");
  await requireFeature("documents.enabled");
  return children;
}
