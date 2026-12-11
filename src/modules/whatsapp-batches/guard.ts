import "server-only";

import type { PlatformPermission } from "@/config/permissions";
import { ActionError } from "@/lib/actions";
import { staffCan, type StaffContext } from "@/modules/identity/authz";

/** Services re-check the caller's permissions (pages and actions check first): `forbidden` otherwise. */
export function assertCan(ctx: StaffContext, permission: PlatformPermission | readonly PlatformPermission[], mode: "all" | "any" = "all"): void {
  if (!staffCan(ctx, typeof permission === "string" ? permission : [...permission], mode)) {
    throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  }
}
