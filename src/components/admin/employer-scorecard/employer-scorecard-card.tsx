import { Gauge } from "lucide-react";
import Link from "next/link";

import { SectionCard } from "@/components/shared/section-card";
import { employerScorecardHref } from "@/modules/employer-scorecard/links";
import { getEmployerSignal } from "@/modules/employer-scorecard/queries";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";

import { SignalBadge } from "./signal-badge";
import { SignalReasons } from "./signal-panel";

const SHOWN_REASONS = 3;

/**
 * "Scorecard" card on an employer's page (aside): the signal, up to three reasons, workers placed and a link to the
 * full scorecard. Staff with orgs.view or candidates.manage only; nothing while the switch is off or for non-employers.
 */
export async function EmployerScorecardCard({ organizationId }: { organizationId: string }) {
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, ["orgs.view", "candidates.manage"], "any") || !(await featureOn("ops.employer_scorecard"))) return null;
  const summary = await getEmployerSignal(ctx, organizationId);
  if (!summary) return null;
  const more = summary.reasons.length - SHOWN_REASONS;
  return (
    <SectionCard id="employer-scorecard" title="Scorecard" icon={<Gauge />} description="From our own records only. Internal: never share it with the employer, partners or workers.">
      <div className="space-y-3" data-testid="employer-scorecard-card">
        <SignalBadge signal={summary.signal} />
        <SignalReasons reasons={summary.reasons.slice(0, SHOWN_REASONS)} />
        {more > 0 ? <p className="text-xs text-muted-foreground">{more === 1 ? "1 more reason" : `${more} more reasons`} on the scorecard.</p> : null}
        <p className="text-sm text-muted-foreground">
          Workers placed: {summary.placedTotal} ({summary.placedThisYear} this year)
        </p>
        <p className="text-sm">
          <Link href={employerScorecardHref(organizationId)} className="font-medium underline underline-offset-4">
            Open the scorecard
          </Link>
        </p>
      </div>
    </SectionCard>
  );
}
