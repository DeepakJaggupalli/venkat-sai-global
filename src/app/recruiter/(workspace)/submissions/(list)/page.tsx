import type { Metadata } from "next";
import { Inbox } from "lucide-react";

import { SUBMISSION_STATUS } from "@/components/recruiter/labels";
import { SubmissionCards, toSubmissionCards } from "@/components/recruiter/new-look/submission-cards";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterSelect } from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { parsePage } from "@/lib/http";
import { logger } from "@/lib/logger";
import { requireOrgMember } from "@/modules/identity/authz";
import { stagesForSubmissions } from "@/modules/partner-portal/tracker";
import { SUBMISSION_STATUS_OPTIONS } from "@/modules/recruitment/constants";
import { listSubmissionsForPartner } from "@/modules/recruitment/queries";
import { featureOn } from "@/modules/settings/feature-gate";

import { sp, viewerTimeZone } from "../../_lib/page-utils";
import { ClassicSubmissionsPage } from "./_components/classic-submissions";

export const metadata: Metadata = { title: "Submissions" };

type Status = (typeof SUBMISSION_STATUS_OPTIONS)[number];

/** Submissions. partner.new_look on: rows with the stage strip; off: the previous table, unchanged. */
export default async function RecruiterSubmissionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireOrgMember("recruitment_partner", "partner.submissions.view");
  const [newLook, trackerOn] = await Promise.all([featureOn("partner.new_look"), featureOn("partner.submission_tracker")]);
  if (!newLook) return <ClassicSubmissionsPage searchParams={searchParams} />;

  const params = await searchParams;
  const raw = sp(params, "status");
  const status = SUBMISSION_STATUS_OPTIONS.includes(raw as Status) ? (raw as Status) : undefined;
  const page = parsePage(params, { defaultSize: 25 });
  const result = await listSubmissionsForPartner(ctx, { status }, page);
  const stages = await stagesForSubmissions(
    ctx,
    result.items.map((s) => s.id),
  ).catch((error: unknown) => {
    logger.warn("Partner submission stages failed", { error });
    return null;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Submissions"
        description="Every candidate your agency submitted, with Venkat Sai's review, feedback and where each candidate is now."
        actions={trackerOn ? [{ label: "Submission tracker", href: "/recruiter/tracker", variant: "outline" }] : undefined}
      />

      <FilterBar paramKeys={["status"]} label="Filter submissions">
        <FilterSelect param="status" label="Our review" allLabel="All review statuses" options={SUBMISSION_STATUS_OPTIONS.map((v) => ({ value: v, label: SUBMISSION_STATUS[v]!.label }))} />
      </FilterBar>

      <div className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <SubmissionCards
          items={toSubmissionCards(result.items, stages)}
          timeZone={viewerTimeZone(ctx)}
          label="Your submissions"
          empty={
            <EmptyState
              variant="plain"
              icon={<Inbox aria-hidden="true" />}
              title={status ? "No submissions with this status" : "No submissions yet"}
              description="Open an assigned requirement and submit a consenting candidate. Their progress will appear here."
              primaryAction={{ label: "View requirements", href: "/recruiter/requirements" }}
            />
          }
        />
      </div>

      {result.pageCount > 1 ? (
        <Pagination pathname="/recruiter/submissions" searchParams={params} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="submissions" />
      ) : null}
    </div>
  );
}
