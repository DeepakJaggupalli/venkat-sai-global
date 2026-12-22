import type { Metadata } from "next";
import { ListTodo } from "lucide-react";
import { z } from "zod";

import { StageStrip } from "@/components/recruiter/new-look/stage-strip";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterSelect } from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { parsePage } from "@/lib/http";
import { requireOrgMember } from "@/modules/identity/authz";
import { isTrackerStage, TRACKER_STAGE_OPTIONS, type TrackerStage } from "@/modules/partner-portal/stages";
import { listTrackerRows, type TrackerRow } from "@/modules/partner-portal/tracker";
import { getSetting } from "@/modules/settings";
import { requireFeature } from "@/modules/settings/feature-gate";

import { sp, viewerTimeZone } from "../_lib/page-utils";
import { StageCounts } from "./_components/stage-counts";

export const metadata: Metadata = { title: "Submission tracker" };

const requirementParam = z.uuid();

/**
 * Submission tracker (partner.submission_tracker, partner.submissions.view): every candidate the agency submitted in
 * the last partner_portal.tracker_months months, with the stage from submitted to departed. Own agency only.
 */
export default async function RecruiterTrackerPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireOrgMember("recruitment_partner", "partner.submissions.view");
  await requireFeature("partner.submission_tracker");
  const params = await searchParams;
  const rawStage = sp(params, "stage");
  const stage: TrackerStage | undefined = isTrackerStage(rawStage) ? rawStage : undefined;
  const parsedRequirement = requirementParam.safeParse(sp(params, "requirement"));
  const requirement = parsedRequirement.success ? parsedRequirement.data : undefined;
  const page = parsePage(params, { defaultSize: 25, maxSize: 100 });
  const months = await getSetting("partner_portal.tracker_months");
  const result = await listTrackerRows(ctx, { months: Number(months), stage, requirement });
  const timeZone = viewerTimeZone(ctx);
  const pageRows = result.rows.slice(page.offset, page.offset + page.pageSize);
  const pageCount = Math.max(1, Math.ceil(result.rows.length / page.pageSize));

  const hrefFor = (next: TrackerStage | undefined) => {
    const q = new URLSearchParams();
    if (next) q.set("stage", next);
    if (requirement) q.set("requirement", requirement);
    const s = q.toString();
    return s ? `/recruiter/tracker?${s}` : "/recruiter/tracker";
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Submission tracker"
        description={`Where each candidate your agency submitted in the last ${result.months} ${result.months === 1 ? "month" : "months"} is now, from submitted to departed. Older submissions stay on the Submissions page.`}
        actions={[{ label: "All submissions", href: "/recruiter/submissions", variant: "outline" }]}
      />

      <StageCounts counts={result.counts} active={stage} hrefFor={hrefFor} />

      <FilterBar paramKeys={["stage", "requirement"]} label="Filter the tracker">
        <FilterSelect param="stage" label="Stage" allLabel="All stages" options={TRACKER_STAGE_OPTIONS} />
        {result.requirements.length > 1 ? <FilterSelect param="requirement" label="Requirement" allLabel="All requirements" options={result.requirements} /> : null}
      </FilterBar>

      <DataTable<TrackerRow>
        caption="Your submitted candidates and their stage"
        rows={pageRows}
        getRowId={(r) => r.submissionId}
        rowLink={(r) => ({ href: `/recruiter/submissions/${r.submissionId}`, label: `Open submission of ${r.candidateName}` })}
        columns={[
          {
            id: "candidate",
            header: "Candidate",
            primary: true,
            cell: (r) => (
              <div className="min-w-0">
                <p className="font-medium text-foreground">{r.candidateName}</p>
                <p className="text-xs text-muted-foreground">{r.code}</p>
              </div>
            ),
          },
          {
            id: "job",
            header: "Requirement and job",
            cell: (r) => (
              <div className="min-w-0">
                <p className="text-sm text-foreground">{r.requirementTitle || "Requirement"}</p>
                {r.jobTitle && r.jobTitle !== r.requirementTitle ? <p className="text-xs text-muted-foreground">{r.jobTitle}</p> : null}
              </div>
            ),
          },
          { id: "submitted", header: "Submitted", nowrap: true, hideOnMobile: true, cell: (r) => <DateText value={r.submittedAt} timeZone={timeZone} /> },
          {
            id: "stage",
            header: "Stage",
            className: "min-w-72",
            cell: (r) => <StageStrip stage={r.stage} interviewed={r.interviewed} stageAt={r.stageAt} timeZone={timeZone} candidateName={r.candidateName} />,
          },
          {
            id: "feedback",
            header: "Feedback from Venkat Sai",
            hideOnMobile: true,
            cell: (r) => (r.partnerFeedback ? <span className="line-clamp-2 text-sm">{r.partnerFeedback}</span> : <span className="text-muted-foreground">—</span>),
          },
        ]}
        empty={
          <EmptyState
            icon={<ListTodo aria-hidden="true" />}
            title={stage || requirement ? "No candidates match these filters" : "No submissions in this period"}
            description={
              stage || requirement
                ? "Choose another stage or requirement, or reset the filters."
                : "Open an assigned requirement and submit a consenting candidate. Their stage will show here."
            }
            primaryAction={stage || requirement ? { label: "Reset filters", href: "/recruiter/tracker" } : { label: "View requirements", href: "/recruiter/requirements" }}
          />
        }
        footer={
          pageCount > 1 ? (
            <Pagination pathname="/recruiter/tracker" searchParams={params} page={page.page} pageCount={pageCount} total={result.rows.length} pageSize={page.pageSize} itemLabel="candidates" />
          ) : null
        }
      />
    </div>
  );
}
