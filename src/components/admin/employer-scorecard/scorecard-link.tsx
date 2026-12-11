import Link from "next/link";

import { employerScorecardHref } from "@/modules/employer-scorecard/links";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * A small "Scorecard" link for a watch-list row (the list's viewers are the scorecard's viewers: orgs.view or
 * candidates.manage). Its accessible name includes the employer. Nothing while the switch is off.
 */
export async function ScorecardLink({ organizationId, organizationName }: { organizationId: string; organizationName: string }) {
  if (!(await featureOn("ops.employer_scorecard"))) return null;
  return (
    <Link href={employerScorecardHref(organizationId)} className="text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground" data-testid="scorecard-link">
      Scorecard<span className="sr-only"> for {organizationName}</span>
    </Link>
  );
}
