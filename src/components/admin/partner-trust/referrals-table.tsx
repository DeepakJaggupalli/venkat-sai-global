import Link from "next/link";

import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterPendingRegion, FilterScope, FilterSelect } from "@/components/shared/filters";
import { Pagination } from "@/components/shared/pagination";
import { StatusBadge } from "@/components/shared/status-badge";
import type { SearchParams } from "@/lib/http";
import { PARTNER_REFERRAL_OUTCOME_LABELS, PARTNER_REFERRAL_OUTCOME_TONES } from "@/modules/partner-trust/labels";
import { PARTNER_REFERRAL_OUTCOMES } from "@/modules/partner-trust/rules";
import type { PartnerReferrals } from "@/modules/partner-trust/types";

/**
 * Candidates a partner referred (one row per submission) with where each one stands. Names link to the candidate for
 * staff with candidates.view; others see the submission code only. Filter by outcome; 50 per page.
 */
export function ReferralsTable({ data, pathname, searchParams, timeZone, filtered }: { data: PartnerReferrals; pathname: string; searchParams: SearchParams; timeZone: string; filtered: boolean }) {
  return (
    <FilterScope>
      <div className="p-4 pb-0">
        <FilterBar paramKeys={["outcome"]}>
          <FilterSelect
            param="outcome"
            label="Outcome"
            allLabel="All outcomes"
            options={PARTNER_REFERRAL_OUTCOMES.map((o) => ({ value: o, label: `${PARTNER_REFERRAL_OUTCOME_LABELS[o]} (${data.counts[o]})` }))}
          />
        </FilterBar>
      </div>
      <FilterPendingRegion>
        <DataTable
          caption="Candidates referred by this partner"
          bordered={false}
          rows={data.rows}
          getRowId={(r) => r.submissionId}
          columns={[
            {
              id: "candidate",
              header: "Candidate",
              primary: true,
              cell: (r) => (
                <div className="min-w-0">
                  {r.candidateId && r.candidateName ? (
                    <Link href={`/admin/candidates/${r.candidateId}`} className="font-medium underline-offset-4 hover:underline">
                      {r.candidateName}
                    </Link>
                  ) : null}
                  <p className="font-mono text-xs text-muted-foreground">{r.code}</p>
                </div>
              ),
            },
            { id: "job", header: "Job", cell: (r) => r.jobTitle ?? "Requirement" },
            { id: "submitted", header: "Submitted", hideOnMobile: true, cell: (r) => <DateText value={r.submittedAt} timeZone={timeZone} /> },
            {
              id: "outcome",
              header: "Outcome",
              cell: (r) => (
                <StatusBadge size="sm" tone={PARTNER_REFERRAL_OUTCOME_TONES[r.outcome]}>
                  {PARTNER_REFERRAL_OUTCOME_LABELS[r.outcome]}
                </StatusBadge>
              ),
            },
          ]}
          empty={
            <EmptyState
              size="sm"
              variant="plain"
              title={filtered ? "No candidates with this outcome" : "No candidates referred yet"}
              description={filtered ? "Choose another outcome." : "Candidates appear here when this partner submits them for an assigned requirement."}
            />
          }
          footer={<Pagination pathname={pathname} searchParams={searchParams} page={data.page} pageCount={data.pageCount} total={data.total} pageSize={data.pageSize} itemLabel="candidates" />}
        />
      </FilterPendingRegion>
    </FilterScope>
  );
}
