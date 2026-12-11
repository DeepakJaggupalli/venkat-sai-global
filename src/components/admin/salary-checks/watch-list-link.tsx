import { ShieldAlert } from "lucide-react";
import Link from "next/link";

import { employerWatchNewHref } from "@/modules/employer-watch/links";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * The single link from salary checks to the employer watch list (its own feature and permissions): the add form
 * prefilled with ids and the reason only (late pay, or unpaid wages), never names or the worker's words. Hidden while
 * the watch list is switched off. `cvSubmissionId` is left out on the By employer tab (no single worker).
 */
export async function SalaryWatchListLink({
  ctx,
  organizationId,
  employer,
  reason,
  cvSubmissionId = null,
}: {
  ctx: StaffContext;
  organizationId: string | null;
  employer: string | null;
  reason: "late_pay" | "unpaid_wages";
  cvSubmissionId?: string | null;
}) {
  if (!staffCan(ctx, ["orgs.manage", "candidates.manage"], "any") || !(await featureOn("ops.employer_watch"))) return null;
  const href = employerWatchNewHref({ cvSubmissionId, source: "checkin", reason, organizationId });
  return (
    <Link href={href} className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-navy underline underline-offset-4" data-testid="salary-watch-link">
      <ShieldAlert aria-hidden="true" className="size-4" />
      {employer ? `Add ${employer} to the watch list` : "Add the employer to the watch list"}
    </Link>
  );
}
