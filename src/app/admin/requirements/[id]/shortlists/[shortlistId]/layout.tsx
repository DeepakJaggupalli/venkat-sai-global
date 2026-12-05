import type { ReactNode } from "react";

import { SHORTLIST_FEATURE, VIEW_PERMISSIONS } from "@/modules/employer-shortlists/constants";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

/**
 * Authorises before the loading skeleton streams, so a missing permission answers with a real 403 and a switched-off
 * feature with a real 404 (builder and preview). The pages and the PDF route still check for themselves.
 */
export default async function ShortlistLayout({ children }: { children: ReactNode }) {
  await requireStaff([...VIEW_PERMISSIONS]);
  await requireFeature(SHORTLIST_FEATURE);
  return children;
}
