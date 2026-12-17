import { Users } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PipelineBoard } from "@/components/admin/requirement-pipeline/pipeline-board";
import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterPendingRegion, FilterScope, FilterSelect, SearchInput } from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { type SearchParams, sp } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { loadRequirementPipeline } from "@/modules/requirement-pipeline/queries";
import { PIPELINE_FILTER_KEYS, pipelineFiltersSchema, type PipelineMoveKind } from "@/modules/requirement-pipeline/schemas";
import {
  APPLICATION_MOVE_PERMISSION,
  CV_MOVE_PERMISSION,
  PIPELINE_FEATURE,
  PIPELINE_MOVES_FEATURE,
  PIPELINE_SOURCE_LABELS,
  PIPELINE_SOURCES,
  PIPELINE_STAGE_LABELS,
  PIPELINE_STAGES,
  PIPELINE_VIEW_PERMISSIONS,
} from "@/modules/requirement-pipeline/stages";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";

import { staffTimeZone } from "../../../pipeline/_shared/server";

export const metadata: Metadata = { title: "Pipeline board" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Candidate pipeline board of one requirement (ops.requirement_pipeline; requirements.view + candidates.view): the
 * people on its shortlists, interview days and job applications in six columns, with filters. Moves (switch
 * ops.requirement_pipeline_moves) use the existing CV and application actions; interview results are recorded on
 * the interview day.
 */
export default async function RequirementPipelinePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  await requireFeature(PIPELINE_FEATURE);
  const ctx = await requireStaff([...PIPELINE_VIEW_PERMISSIONS]);
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const query = await searchParams;
  const filters = pipelineFiltersSchema.parse(Object.fromEntries(PIPELINE_FILTER_KEYS.map((k) => [k, sp(query, k)])));
  const [board, movesOn] = await Promise.all([loadRequirementPipeline(ctx, id, filters), featureOn(PIPELINE_MOVES_FEATURE)]);
  if (!board) notFound();

  const movable: PipelineMoveKind[] = movesOn
    ? [...(staffCan(ctx, CV_MOVE_PERMISSION) ? (["cv"] as const) : []), ...(staffCan(ctx, APPLICATION_MOVE_PERMISSION) ? (["application"] as const) : [])]
    : [];
  const filtered = PIPELINE_FILTER_KEYS.some((k) => filters[k]);
  const r = board.requirement;
  const requirementHref = `/admin/requirements/${r.id}`;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={r.code}
        title="Pipeline board"
        description={r.organizationName ? `${r.title} · ${r.organizationName}` : r.title}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Requirements", href: "/admin/requirements" }, { label: r.code, href: requirementHref }, { label: "Pipeline" }]}
        actions={{ label: "Back to requirement", href: requirementHref, variant: "outline" }}
      />
      <p className="text-sm text-muted-foreground" data-testid="requirement-pipeline-legend">
        {[
          "One card per person, in the furthest column their records reach: this requirement's shortlists and interview days, the CV stage, and applications to its jobs with their mobilisation. A CV stage is the same on every requirement.",
          board.trackerOn ? `Stuck: the medical or visa step has not moved for more than ${board.stuckDays} days (Settings, Recruitment).` : null,
        ]
          .filter(Boolean)
          .join(" ")}
      </p>

      {!board.bookingsShown ? (
        <Callout tone="info" title="Interview days are hidden">
          People booked on this requirement&apos;s interview days need the permission to schedule and record assessments.
        </Callout>
      ) : null}
      {board.truncated ? (
        <Callout tone="info" title={`Showing the newest ${board.maxCards} people`}>
          This requirement has more people than one board shows. Use the filters to narrow the board, or raise the limit in Settings (Requirement pipeline).
        </Callout>
      ) : null}
      {!movesOn ? (
        <Callout tone="info" title="View only">
          Move buttons are switched off. Change stages on each CV or application page.
        </Callout>
      ) : null}

      <FilterScope>
        <FilterBar label="Filter the pipeline board" paramKeys={PIPELINE_FILTER_KEYS} search={<SearchInput label="Search by name or code" placeholder="Name, VSG-CV-… or application code" />}>
          <FilterSelect param="stage" label="Stage" allLabel="All stages" options={PIPELINE_STAGES.map((s) => ({ value: s, label: PIPELINE_STAGE_LABELS[s] }))} />
          <FilterSelect param="trade" label="Trade" allLabel="All trades" options={board.trades} />
          <FilterSelect param="source" label="Source" allLabel="All sources" options={PIPELINE_SOURCES.map((s) => ({ value: s, label: PIPELINE_SOURCE_LABELS[s] }))} />
          {board.trackerOn ? <FilterSelect param="stuck" label="Warnings" allLabel="Everyone" options={[{ value: "1", label: `Stuck only (${board.stuckCount})` }]} /> : null}
          <FilterSelect param="closed" label="Not going ahead" allLabel="Hide not going ahead" options={[{ value: "1", label: `Show not going ahead (${board.closedCount})` }]} />
        </FilterBar>
        <FilterPendingRegion>
          {filtered && !board.shown ? (
            <EmptyState icon={<Users />} title="Nobody matches these filters" description="Clear a filter to see more people." />
          ) : (
            <PipelineBoard requirementId={r.id} columns={board.columns} stages={filters.stage ? [filters.stage] : PIPELINE_STAGES} movable={movable} timeZone={staffTimeZone(ctx)} />
          )}
        </FilterPendingRegion>
      </FilterScope>
    </div>
  );
}
