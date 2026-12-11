import { Users } from "lucide-react";

import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import type { EmployerScorecard } from "@/modules/employer-scorecard/types";

/**
 * Workers placed, per year: Send your CV journeys that reached Departed and hiring-pipeline placements that joined,
 * side by side (never merged per person), plus what is on the way now.
 */
export function PlacedSection({ scorecard }: { scorecard: EmployerScorecard }) {
  const { placed, timeZone } = scorecard;
  return (
    <SectionCard
      id="scorecard-placed"
      title="Workers placed"
      icon={<Users />}
      description="Only workers whose CV or placement names this employer are counted. Someone who went through both Send your CV and the hiring pipeline can appear in both columns."
    >
      <div className="space-y-4">
        {placed.byYear.length ? (
          <DataTable
            caption="Workers placed with this employer, by year"
            bordered={false}
            rows={placed.byYear}
            getRowId={(y) => String(y.year)}
            columns={[
              { id: "year", header: "Year", primary: true, cell: (y) => y.year },
              { id: "cv", header: "Send your CV (Departed)", align: "right", cell: (y) => y.cv },
              { id: "pipeline", header: "Hiring pipeline (joined)", align: "right", cell: (y) => y.pipeline },
              { id: "total", header: "Total", align: "right", cell: (y) => y.total },
            ]}
          />
        ) : (
          <EmptyState size="sm" variant="plain" title="No workers placed with this employer yet" description="A worker counts once their CV reaches Departed, or their placement joins, with this employer named." />
        )}
        <KeyValueList
          columns={2}
          dense
          items={[
            { label: "On the way now (Send your CV)", value: placed.cvInProgress, hint: "Selected, Medical, Visa or Ticket" },
            { label: "On the way now (hiring pipeline)", value: placed.pipelineInProgress, hint: "Pending joining or mobilising" },
            { label: "Replacements needed", value: placed.replacementsNeeded },
            { label: "Last placed", value: placed.lastPlacedAt ? <DateText value={placed.lastPlacedAt} timeZone={timeZone} /> : "Never" },
          ]}
        />
      </div>
    </SectionCard>
  );
}
