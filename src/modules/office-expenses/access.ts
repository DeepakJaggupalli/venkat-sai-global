import "server-only";

import { forbidden } from "@/modules/commercial/errors";
import { staffCan, type StaffContext } from "@/modules/identity/authz";

import { OFFICE_EXPENSES_PERMISSION } from "./rules";

/** Services and queries re-check the caller even though pages, actions and the export route already did. */
export function assertOfficeExpensesStaff(ctx: StaffContext): void {
  if (!staffCan(ctx, OFFICE_EXPENSES_PERMISSION)) throw forbidden();
}
