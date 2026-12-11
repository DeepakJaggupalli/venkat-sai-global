import Link from "next/link";
import type { ReactNode } from "react";

import { DataTable } from "@/components/shared/data-table";
import { RelativeTime } from "@/components/shared/relative-time";
import { StatusBadge } from "@/components/shared/status-badge";
import { REFERRAL_OUTCOME_LABELS, REFERRAL_OUTCOME_NEXT_STEP, REFERRER_STATUS_LABELS } from "@/modules/referrals/schemas";
import type { NotCountedItem } from "@/modules/referrals/worker-queries";

const LINK = "font-medium text-navy underline-offset-4 hover:underline";

/**
 * Referrals, Not counted: CVs that came with a referral code but used the referrer's own number, came from someone
 * who applied before, or went over the monthly limit. No phone numbers (the CV page has them, with the permission).
 */
export function NotCountedTable({ items, empty, footer }: { items: NotCountedItem[]; empty: ReactNode; footer: ReactNode }) {
  return (
    <DataTable
      caption="CVs that came with a referral code but were not counted"
      rows={items}
      getRowId={(r) => r.id}
      columns={[
        {
          id: "cv",
          header: "Person",
          primary: true,
          cell: (r) => (
            <div className="min-w-0" data-testid="not-counted-row">
              <Link href={`/admin/cv-submissions/${r.cvSubmissionId}`} className={LINK}>
                {r.name}
              </Link>
              <p className="text-xs text-muted-foreground">
                <span className="font-mono">{r.cvCode}</span> · {r.tradeLabel}
              </p>
            </div>
          ),
        },
        {
          id: "referrer",
          header: "Referrer",
          cell: (r) => (
            <div className="min-w-0">
              <Link href={`/admin/referrals?referrer=${r.referrer.id}`} className={LINK}>
                {r.referrer.name}
              </Link>
              <p className="text-xs text-muted-foreground">
                Code{" "}
                <span className="font-mono font-semibold text-foreground" translate="no">
                  {r.referrer.code}
                </span>
              </p>
              {r.referrer.status === "blocked" ? (
                <StatusBadge tone="danger" size="sm" className="mt-1">
                  {REFERRER_STATUS_LABELS.blocked}
                </StatusBadge>
              ) : null}
            </div>
          ),
        },
        {
          id: "reason",
          header: "Reason",
          cell: (r) => (
            <div className="min-w-0 space-y-1">
              <StatusBadge tone="warning" size="sm">
                {REFERRAL_OUTCOME_LABELS[r.outcome]}
              </StatusBadge>
              <p className="max-w-sm text-xs text-muted-foreground">{REFERRAL_OUTCOME_NEXT_STEP[r.outcome]}</p>
            </div>
          ),
        },
        { id: "received", header: "Received", hideOnMobile: true, nowrap: true, cell: (r) => <RelativeTime value={r.createdAt} /> },
      ]}
      empty={empty}
      footer={footer}
    />
  );
}
