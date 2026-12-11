import { Gift } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { logger } from "@/lib/logger";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { REFERRAL_OUTCOME_LABELS, REFERRAL_OUTCOME_NEXT_STEP, REFERRER_SOURCE_LABELS, REFERRER_STATUS_LABELS } from "@/modules/referrals/schemas";
import { getCvReferralCard, type CvReferralCardData } from "@/modules/referrals/worker-queries";
import { featureOn } from "@/modules/settings/feature-gate";

const LINK = "font-medium text-navy underline underline-offset-4";

/**
 * "Referral" on the CV page (candidates.manage): who referred this CV (code, where the link was made, counted or why
 * not, linked by staff), and how many friends this worker referred with their own link. No phone numbers. Nothing
 * while site.referrals is off, when neither applies, or if loading fails.
 */
export async function CvReferralCard({ cvSubmissionId }: { cvSubmissionId: string }) {
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, "candidates.manage")) return null;
  let data: CvReferralCardData | null;
  try {
    if (!(await featureOn("site.referrals"))) return null;
    data = await getCvReferralCard(ctx, cvSubmissionId);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("CV referral card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!data) return null;
  const { referredBy, referrals } = data;

  return (
    <SectionCard title="Referral" icon={<Gift aria-hidden="true" />}>
      <div className="space-y-3 text-sm text-foreground" data-testid="cv-referral-card">
        {referredBy ? (
          <div className="space-y-1.5">
            <p>
              Referred by{" "}
              <Link href={`/admin/referrals?referrer=${referredBy.referrerId}`} className={LINK}>
                {referredBy.name}
              </Link>{" "}
              (
              <strong className="font-mono font-semibold" translate="no" data-testid="referral-code">
                {referredBy.code}
              </strong>
              , {REFERRER_SOURCE_LABELS[referredBy.source]})
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <span data-testid="cv-referral-outcome">
                <StatusBadge tone={referredBy.outcome === "counted" ? "success" : "warning"} size="sm">
                  {referredBy.outcome === "counted" ? REFERRAL_OUTCOME_LABELS.counted : `Not counted: ${REFERRAL_OUTCOME_LABELS[referredBy.outcome]}`}
                </StatusBadge>
              </span>
              {referredBy.byStaff ? (
                <StatusBadge tone="neutral" size="sm">
                  Linked by staff{referredBy.decidedByName ? ` (${referredBy.decidedByName})` : ""}
                </StatusBadge>
              ) : null}
              {referredBy.status === "blocked" ? (
                <StatusBadge tone="danger" size="sm">
                  Referrer {REFERRER_STATUS_LABELS.blocked.toLowerCase()}
                </StatusBadge>
              ) : null}
            </div>
            {referredBy.outcome !== "counted" ? (
              <p className="text-muted-foreground" data-testid="cv-referral-next-step">
                It does not count for the referrer. {REFERRAL_OUTCOME_NEXT_STEP[referredBy.outcome]}{" "}
                <Link href={`/admin/referrals?view=not_counted&referrer=${referredBy.referrerId}`} className={LINK}>
                  Open Referrals, Not counted
                </Link>
                .
              </p>
            ) : null}
          </div>
        ) : null}
        {referrals ? (
          <p data-testid="cv-referral-own">
            This worker referred{" "}
            <Link href={`/admin/referrals?referrer=${referrals.referrerId}`} className={LINK}>
              {referrals.counted} {referrals.counted === 1 ? "friend" : "friends"}
            </Link>{" "}
            with code{" "}
            <span className="font-mono font-semibold" translate="no">
              {referrals.code}
            </span>{" "}
            ({referrals.thisMonth} this month)
            {referrals.notCounted > 0 ? (
              <>
                {", "}
                <Link href={`/admin/referrals?view=not_counted&referrer=${referrals.referrerId}`} className={LINK}>
                  {referrals.notCounted} not counted
                </Link>
              </>
            ) : null}
            .
          </p>
        ) : null}
      </div>
    </SectionCard>
  );
}
