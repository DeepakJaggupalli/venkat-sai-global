import { ShieldCheck } from "lucide-react";
import Link from "next/link";

import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { PARTNER_CHECK_STATE_LABELS, PARTNER_CHECK_STATE_TONES } from "@/modules/partner-trust/labels";
import { partnerTrustHref } from "@/modules/partner-trust/links";
import { getPartnerTrust } from "@/modules/partner-trust/queries";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * "Trust" card on a recruitment partner's organisation page (aside): public check state, open money reports, referred
 * and departed candidates, and a link to the partner's trust page. Staff with partners.view (or partners.manage)
 * only; nothing while ops.partner_trust is off. Internal: never shown to the partner.
 */
export async function PartnerTrustCard({ organizationId }: { organizationId: string }) {
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, ["partners.view", "partners.manage"], "any") || !(await featureOn("ops.partner_trust"))) return null;
  const trust = await getPartnerTrust(ctx, organizationId);
  if (!trust) return null;
  const state = trust.checkState ?? "none";
  return (
    <SectionCard id="partner-trust" title="Trust" icon={<ShieldCheck />} description="From our own records. Internal: never share it with the partner.">
      <div className="space-y-3" data-testid="partner-trust-card">
        <StatusBadge tone={PARTNER_CHECK_STATE_TONES[state]}>{PARTNER_CHECK_STATE_LABELS[state]}</StatusBadge>
        {trust.openMoneyReports > 0 ? (
          <p className="text-sm font-medium text-danger-strong">
            {trust.openMoneyReports === 1 ? "1 open money demand report" : `${trust.openMoneyReports} open money demand reports`}
          </p>
        ) : null}
        <p className="text-sm text-muted-foreground">
          Candidates referred: {trust.referred} ({trust.departed} departed)
        </p>
        <p className="text-sm text-muted-foreground">
          Code of conduct accepted by {trust.conductAccepted} of {trust.submittingMembers} active {trust.submittingMembers === 1 ? "member who submits" : "members who submit"} candidates
        </p>
        <p className="text-sm">
          <Link href={partnerTrustHref(organizationId)} className="font-medium underline underline-offset-4">
            Open the trust page
          </Link>
        </p>
      </div>
    </SectionCard>
  );
}
