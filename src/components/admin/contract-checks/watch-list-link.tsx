import { ShieldAlert } from "lucide-react";
import Link from "next/link";

import { employerWatchNewHref } from "@/modules/employer-watch/links";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * The single link from a contract problem to the employer watch list (its own feature and permissions): the add form
 * prefilled with ids only, never names or the worker's words. Hidden while the watch list is switched off.
 */
export async function WatchListLink({ ctx, cvSubmissionId, organizationId, employer }: { ctx: StaffContext; cvSubmissionId: string; organizationId: string | null; employer: string | null }) {
  if (!staffCan(ctx, ["orgs.manage", "candidates.manage"], "any") || !(await featureOn("ops.employer_watch"))) return null;
  const href = employerWatchNewHref({ cvSubmissionId, source: "checkin", reason: "contract_switching", organizationId });
  return (
    <Link href={href} className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-navy underline underline-offset-4" data-testid="contract-watch-link">
      <ShieldAlert aria-hidden="true" className="size-4" />
      {employer ? `Add ${employer} to the watch list` : "Add the employer to the watch list"}
    </Link>
  );
}
