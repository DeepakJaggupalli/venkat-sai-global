import type { ReactNode } from "react";

import { requireStaff } from "@/modules/identity/authz";
import { BATCH_PERMISSIONS } from "@/modules/whatsapp-batches/rules";

/**
 * A batch queue needs more than the template library the parent layout lets through: authorise before its loading
 * skeleton streams, so staff without it get a real 403. The page checks again (and the batch's own scope).
 */
export default async function Layout({ children }: { children: ReactNode }) {
  await requireStaff([...BATCH_PERMISSIONS]);
  return children;
}
