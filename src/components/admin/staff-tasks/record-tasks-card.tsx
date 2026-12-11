import { listStaffOptions } from "@/components/admin/queries";
import { logger } from "@/lib/logger";
import { getStaffContext } from "@/modules/identity/authz";
import { listRecordTasks } from "@/modules/operations/queries";
import { staffZone } from "@/modules/operations/task-access";
import { RECORD_CARD_LIMIT, type RecordTaskType } from "@/modules/operations/task-rules";
import { featureOn } from "@/modules/settings/feature-gate";

import { RecordTasksView } from "./record-tasks-view";

/**
 * "Tasks and follow-ups" card for the CV, organisation, requirement, booking and help request pages. Renders nothing
 * without a staff context, while ops.staff_tasks is off, when the viewer cannot open that kind of record, or when
 * loading fails (the page around it keeps working; the error name is logged).
 */
export async function RecordTasksCard({ relatedType, relatedId }: { relatedType: RecordTaskType; relatedId: string }) {
  if (!(await featureOn("ops.staff_tasks"))) return null;
  const ctx = await getStaffContext();
  if (!ctx) return null;
  const now = new Date();
  let loaded: [Awaited<ReturnType<typeof listRecordTasks>>, Awaited<ReturnType<typeof listStaffOptions>>];
  try {
    loaded = await Promise.all([listRecordTasks(ctx, relatedType, relatedId, RECORD_CARD_LIMIT), listStaffOptions()]);
  } catch (error) {
    logger.error("Record tasks card could not load", { relatedType, error: error instanceof Error ? error.name : "unknown" });
    return null;
  }
  const [tasks, staff] = loaded;
  if (!tasks) return null;
  return (
    <RecordTasksView
      relatedType={relatedType}
      relatedId={relatedId}
      items={tasks.items}
      total={tasks.total}
      staff={staff}
      viewerId={ctx.user.id}
      now={now}
      zone={staffZone(ctx)}
    />
  );
}
