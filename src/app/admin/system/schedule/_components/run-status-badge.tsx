import { StatusBadge } from "@/components/shared/status-badge";
import type { LastRunStatus } from "@/modules/background-tasks/queries";

import { RUN_STATUS_LABEL, RUN_STATUS_TONE } from "./labels";

export function RunStatusBadge({ status }: { status: LastRunStatus }) {
  return (
    <StatusBadge tone={RUN_STATUS_TONE[status]} size="sm">
      {RUN_STATUS_LABEL[status]}
    </StatusBadge>
  );
}
