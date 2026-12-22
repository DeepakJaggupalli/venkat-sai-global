import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { QR_CAMPAIGNS_FEATURE, QR_CAMPAIGNS_VIEW } from "@/modules/qr-campaigns/labels";
import { requireFeature } from "@/modules/settings/feature-gate";

/**
 * Authorises before the loading skeleton streams, so a missing permission answers with a real 403 and a switched-off
 * tracker with a real 404. Pages, the QR download and the actions still check for themselves.
 */
export default async function QrCampaignsLayout({ children }: { children: ReactNode }) {
  await requireStaff(QR_CAMPAIGNS_VIEW);
  await requireFeature(QR_CAMPAIGNS_FEATURE);
  return children;
}
