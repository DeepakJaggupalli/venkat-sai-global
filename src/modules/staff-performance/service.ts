import "server-only";

import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import type { ReportRange } from "@/modules/owner-report/types";

import { STAFF_PERFORMANCE_AUDIT, STAFF_PERFORMANCE_PERMISSIONS } from "./metrics";

/** Records that a manager opened the page: the period only (no names, no numbers). */
export async function logStaffPerformanceViewed(ctx: StaffContext, range: Pick<ReportRange, "kind" | "startDay" | "partial">): Promise<void> {
  if (!staffCan(ctx, [...STAFF_PERFORMANCE_PERMISSIONS])) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  await audit({
    action: STAFF_PERFORMANCE_AUDIT.viewed,
    entityType: "staff_performance",
    actorUserId: ctx.user.id,
    actorType: "staff",
    metadata: { period: range.kind, start: range.startDay, partial: range.partial },
  });
}
