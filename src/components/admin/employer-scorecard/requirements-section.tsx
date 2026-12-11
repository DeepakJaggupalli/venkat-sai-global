import { ClipboardList } from "lucide-react";
import Link from "next/link";

import { RequirementStatusBadge } from "@/components/employer/requirement-status-badge";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import type { EmployerScorecard } from "@/modules/employer-scorecard/types";
import { REQUIREMENT_STATUS_LABELS, REQUIREMENT_STATUS_VALUES } from "@/modules/operations/constants";

/**
 * The employer's requirements (drafts left out): counts per status for everyone, and the latest ones with their
 * hiring-pipeline placements for requirements.view. Information only; it never changes the signal.
 */
export function RequirementsSection({ scorecard }: { scorecard: EmployerScorecard }) {
  const { requirements, timeZone } = scorecard;
  const statuses = REQUIREMENT_STATUS_VALUES.filter((s) => requirements.byStatus[s]);
  return (
    <SectionCard
      id="scorecard-requirements"
      title="Requirements"
      icon={<ClipboardList />}
      description="Requirements this employer sent with its account, or that staff entered for it. Requirements from the public form without an employer account are not counted."
    >
      <div className="space-y-4">
        <KeyValueList
          columns={2}
          dense
          items={[
            { label: "Requirements", value: requirements.total },
            { label: "Positions asked for", value: requirements.positions },
            { label: "By status", value: statuses.length ? statuses.map((s) => `${REQUIREMENT_STATUS_LABELS[s]}: ${requirements.byStatus[s]}`).join(" · ") : "None yet", fullWidth: true },
          ]}
        />
        {requirements.recent?.length ? (
          <DataTable
            caption="Latest requirements of this employer"
            bordered={false}
            rows={requirements.recent}
            getRowId={(r) => r.id}
            columns={[
              {
                id: "title",
                header: "Requirement",
                primary: true,
                cell: (r) => (
                  <Link href={`/admin/requirements/${r.id}`} className="font-medium underline underline-offset-4">
                    {r.code}: {r.title}
                  </Link>
                ),
              },
              { id: "positions", header: "Positions", align: "right", cell: (r) => r.totalPositions },
              { id: "placements", header: "Joined (pipeline)", align: "right", cell: (r) => r.placements },
              { id: "status", header: "Status", cell: (r) => <RequirementStatusBadge status={r.status} /> },
              { id: "submitted", header: "Submitted", cell: (r) => <DateText value={r.submittedAt} timeZone={timeZone} /> },
              { id: "closed", header: "Closed", cell: (r) => <DateText value={r.closedAt} timeZone={timeZone} /> },
            ]}
          />
        ) : null}
      </div>
    </SectionCard>
  );
}
