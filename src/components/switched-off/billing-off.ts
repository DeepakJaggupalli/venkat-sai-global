import "server-only";

import { getInvoiceForViewer } from "@/modules/commercial/queries";
import type { InvoiceViewerAccess } from "@/modules/commercial/types";
import { PORTAL_BASE_PATH } from "@/modules/identity/authz";
import { featureOff } from "@/modules/settings/feature-gate";

import { BILLING_SWITCH } from "./billing-switch";

type BillingOff = { feature: (typeof BILLING_SWITCH)[keyof typeof BILLING_SWITCH]; portalHome: string };

/**
 * For the shared /billing pages: the switch and portal home to show when an organisation member opens an invoice while
 * their portal's Billing switch is off. Staff and individual buyers are never affected (null).
 */
export async function memberBillingOff(access: Pick<InvoiceViewerAccess, "viewer" | "organizationType">): Promise<BillingOff | null> {
  if (access.viewer !== "member" || !access.organizationType) return null;
  const feature = BILLING_SWITCH[access.organizationType];
  return (await featureOff(feature)) ? { feature, portalHome: PORTAL_BASE_PATH[access.organizationType] } : null;
}

/** Same check from an invoice id (checkout return pages); null when the invoice is unknown or not the viewer's. */
export async function memberBillingOffForInvoice(invoiceId: string | null): Promise<BillingOff | null> {
  if (!invoiceId) return null;
  const data = await getInvoiceForViewer(invoiceId);
  return data ? memberBillingOff(data.access) : null;
}
