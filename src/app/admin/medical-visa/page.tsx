import { Stethoscope } from "lucide-react";
import type { Metadata } from "next";

import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterPendingRegion, FilterScope, FilterSelect } from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { type SearchParams, sp } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { listTravelBoard } from "@/modules/travel-steps/queries";
import { MEDICAL_VISA_FEATURE, TRAVEL_STEP_LABELS, TRAVEL_STEP_VALUES, TRAVEL_STEPS_PERMISSION } from "@/modules/travel-steps/rules";
import { boardFiltersSchema } from "@/modules/travel-steps/schemas";

import { staffTimeZone } from "../pipeline/_shared/server";
import { TravelBoardTable } from "./_components/board-table";

export const metadata: Metadata = { title: "Medical and visa" };

/**
 * Medical and visa board (ops.medical_visa_tracker, recruitment.mobilisation): every website CV at Selected to Ticket
 * and every placement still being prepared, with the current step, its dates, who changed it and the Blocked / Stuck
 * warnings. Filters: employer, requirement, step, stuck only. CV rows are edited on the CV page, placement rows on
 * their mobilisation record.
 */
export default async function MedicalVisaPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature(MEDICAL_VISA_FEATURE);
  const staff = await requireStaff(TRAVEL_STEPS_PERMISSION);
  const params = await searchParams;
  const filters = boardFiltersSchema.parse({ employer: sp(params, "employer"), requirement: sp(params, "requirement"), step: sp(params, "step"), stuck: sp(params, "stuck") });
  const board = await listTravelBoard(staff, filters);
  const filtered = Boolean(filters.employer || filters.requirement || filters.step || filters.stuck);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Medical and visa"
        description="Selected workers between selection and travel: medical, visa, stamping, emigration clearance (eMigrate) and ticket."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Mobilisation", href: "/admin/mobilisation" }, { label: "Medical and visa" }]}
        actions={{ label: "Mobilisation", href: "/admin/mobilisation", variant: "outline" }}
      />
      <p className="text-sm text-muted-foreground" data-testid="medical-visa-legend">
        {`Blocked: medical unfit or visa rejected (the CV stage never changes by itself). Stuck: a website CV whose step has not moved for more than ${board.stuckDays} days, or a placement whose mobilisation record has not changed for that long (Settings, Recruitment). Website CVs are edited on the CV page, placements on their mobilisation record.`}
      </p>
      {!board.showsCvs ? (
        <Callout tone="info" title="Website CVs are hidden">
          Website CV rows need the permission to view candidates. Only placements are listed.
        </Callout>
      ) : null}
      {board.truncated ? (
        <Callout tone="info" title="Showing the most recent 500 of a track">
          Use the filters to narrow the list.
        </Callout>
      ) : null}
      <FilterScope>
        <FilterBar paramKeys={["employer", "requirement", "step", "stuck"]}>
          <FilterSelect param="step" label="Step" allLabel="All steps" options={TRAVEL_STEP_VALUES.map((s) => ({ value: s, label: `${TRAVEL_STEP_LABELS[s]} (${board.stepCounts[s]})` }))} />
          <FilterSelect param="employer" label="Employer" allLabel="All employers" options={board.employers} />
          <FilterSelect param="requirement" label="Requirement" allLabel="All requirements" options={board.requirements} />
          <FilterSelect param="stuck" label="Warnings" allLabel="All workers" options={[{ value: "1", label: `Stuck only (${board.stuckCount})` }]} />
        </FilterBar>
        <FilterPendingRegion>
          <TravelBoardTable
            rows={board.rows}
            timeZone={staffTimeZone(staff)}
            empty={
              <EmptyState
                icon={<Stethoscope />}
                title={filtered ? "No workers match these filters" : "Nobody is between selection and travel"}
                description={
                  filtered
                    ? "Clear a filter to see more workers."
                    : "Website CVs appear here when their stage is Selected, Medical, Visa or Ticket; placements while their mobilisation is being prepared."
                }
              />
            }
          />
        </FilterPendingRegion>
      </FilterScope>
    </div>
  );
}
