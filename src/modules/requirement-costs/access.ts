import "server-only";

import type { PlatformPermission } from "@/config/permissions";
import { env } from "@/lib/env";
import { forbidden } from "@/modules/commercial/errors";
import { staffCan, type StaffContext } from "@/modules/identity/authz";

/** Services and queries re-check the caller even though pages and actions already did. */
export function assertCostsStaff(ctx: StaffContext, permission: PlatformPermission): void {
  if (!staffCan(ctx, permission)) throw forbidden();
}

/** Platform time zone (env DEFAULT_TIMEZONE), validated before it reaches SQL; Asia/Kolkata otherwise. */
export function platformZone(): string {
  try {
    const zone = env().DEFAULT_TIMEZONE;
    return /^[A-Za-z_]+(?:\/[A-Za-z_+-]+){0,2}$/.test(zone) ? zone : "Asia/Kolkata";
  } catch {
    return "Asia/Kolkata";
  }
}
