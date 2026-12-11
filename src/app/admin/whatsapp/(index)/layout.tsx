import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { BATCH_PERMISSIONS } from "@/modules/whatsapp-batches/rules";

/**
 * The batch list needs more than the template library the parent layout lets through: authorise before its loading
 * skeleton streams, so staff without it get a real 403 (a check thrown inside the page would arrive after a 200
 * status). The page checks again.
 */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireStaff([...BATCH_PERMISSIONS]);
  return children;
}
