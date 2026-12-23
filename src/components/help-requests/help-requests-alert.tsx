import { Siren } from "lucide-react";

import { Callout } from "@/components/shared/callout";
import { formatRelative } from "@/lib/format";
import { logger } from "@/lib/logger";
import { countHelpRequests } from "@/modules/help-requests/queries";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * Command Centre home banner while urgent help requests wait for someone to take them (candidates.manage only).
 * Hidden while ops.help_requests is off, like the help requests pages it links to.
 */
export async function HelpRequestsAlert({ staff }: { staff: StaffContext }) {
  if (!staffCan(staff, "candidates.manage") || !(await featureOn("ops.help_requests"))) return null;
  const counts = await countHelpRequests(staff).catch((error: unknown) => {
    logger.warn("Help request count failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  });
  if (!counts?.open) return null;
  const n = counts.open;
  return (
    <div data-testid="help-requests-alert">
      <Callout
        tone="warning"
        icon={<Siren aria-hidden="true" />}
        title={`${n} urgent help ${n === 1 ? "request is" : "requests are"} waiting`}
        action={{ label: "Open help requests", href: "/admin/help-requests" }}
      >
        {counts.oldestOpenAt ? `The oldest was sent ${formatRelative(counts.oldestOpenAt)}. ` : ""}Press Take it and contact the worker.
      </Callout>
    </div>
  );
}
