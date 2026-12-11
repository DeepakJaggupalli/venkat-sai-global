import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { LIBRARY_PERMISSIONS } from "@/modules/whatsapp-batches/rules";

/**
 * WhatsApp messages: checks the switch and that the staff member may see at least the template library (a real 404 /
 * 403). Pages that need more (batches, the template editor) answer a real 403 themselves: loading skeletons sit only
 * under a layout that checks the page's own permissions first ((index) and [id]), never above a stricter page.
 */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireFeature("ops.whatsapp_batches");
  await requireStaff([...LIBRARY_PERMISSIONS], "any");
  return children;
}
