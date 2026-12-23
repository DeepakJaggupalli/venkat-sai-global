import type { ReactNode } from "react";

import { ACCOUNTS_EXPORT_FEATURE, ACCOUNTS_EXPORT_PERMISSION } from "@/modules/accounts-export/rules";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

/**
 * Authorises before the loading skeleton streams, so a missing permission answers with a real 403 and a switched-off
 * export with a real 404. The page and the download route still check for themselves.
 */
export default async function AccountsExportLayout({ children }: { children: ReactNode }) {
  await requireStaff(ACCOUNTS_EXPORT_PERMISSION);
  await requireFeature(ACCOUNTS_EXPORT_FEATURE);
  return children;
}
