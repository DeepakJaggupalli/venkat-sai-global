import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

/** Authorises before the loading skeleton streams (resume requests hold sensitive details: candidates.manage). Pages check again. */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireStaff("candidates.manage");
  await requireFeature("services.resume_writing");
  return children;
}
