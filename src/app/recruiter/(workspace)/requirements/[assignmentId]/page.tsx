import type { Metadata } from "next";
import { Inbox, UserPlus } from "lucide-react";

import { FigureStrip } from "@/components/employer/look/figure-strip";
import { LookSection } from "@/components/employer/look/look-section";
import { PortalBreadcrumb } from "@/components/layout/portal-breadcrumb";
import { ASSIGNMENT_STATUS, daysUntil, labelOf } from "@/components/recruiter/labels";
import { slotsLeftText } from "@/components/recruiter/new-look/requirement-cards";
import { RequirementRoles } from "@/components/recruiter/new-look/requirement-roles";
import { SubmissionCards, toSubmissionCards } from "@/components/recruiter/new-look/submission-cards";
import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { KeyValueList } from "@/components/shared/key-value-list";
import { MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { logger } from "@/lib/logger";
import { requireOrgMember } from "@/modules/identity/authz";
import { stagesForSubmissions } from "@/modules/partner-portal/tracker";
import { getAssignmentForPartner, listSubmissionsForPartner } from "@/modules/recruitment/queries";
import { featureOn } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";

import { loadOr404, viewerTimeZone } from "../../_lib/page-utils";
import { ClassicRequirementDetailPage, COMMISSION_MODEL_LABELS } from "./_components/classic-requirement-detail";

export const metadata: Metadata = { title: "Requirement" };

type Params = { assignmentId: string };

/**
 * One assigned requirement. partner.new_look on: figures (positions, slots left, due date), the roles as spec rows and
 * your submissions with their stage strip; off: the previous page, unchanged. Same data and permissions in both.
 */
export default async function RecruiterRequirementDetailPage({ params }: { params: Promise<Params> }) {
  const ctx = await requireOrgMember("recruitment_partner", "partner.requirements.view");
  if (!(await featureOn("partner.new_look"))) return <ClassicRequirementDetailPage params={params} />;

  const { assignmentId } = await params;
  const assignment = await loadOr404(getAssignmentForPartner(ctx, assignmentId));
  const canSeeSubmissions = ctx.permissions.has("partner.submissions.view");
  const [submissions, countries] = await Promise.all([
    canSeeSubmissions ? listSubmissionsForPartner(ctx, { assignmentId: assignment.id }, { page: 1, pageSize: 50, offset: 0 }) : Promise.resolve(null),
    countryOptions(),
  ]);
  const stages = submissions?.items.length
    ? await stagesForSubmissions(
        ctx,
        submissions.items.map((s) => s.id),
      ).catch((error: unknown) => {
        logger.warn("Partner requirement stages failed", { error });
        return null;
      })
    : null;
  const timeZone = viewerTimeZone(ctx);
  const countryName = new Map(countries.map((c) => [c.value, c.label]));
  const status = labelOf(ASSIGNMENT_STATUS, assignment.status);
  const verified = ctx.organization.status === "verified";
  const canSubmit = ctx.permissions.has("partner.candidates.submit");
  const limitReached = assignment.submissionLimit !== null && assignment.submissionsUsed >= assignment.submissionLimit;
  const open = assignment.status === "active";
  const cc = assignment.job?.countryCode ?? assignment.requirement?.countryCode ?? null;
  const location = [assignment.job?.city ?? assignment.requirement?.locations, cc ? (countryName.get(cc) ?? cc) : null].filter(Boolean).join(", ");
  const days = daysUntil(assignment.dueDate);
  const terms = assignment.commissionTerms;
  const submitHref = `/recruiter/requirements/${assignment.id}/submit`;
  const mayAdd = canSubmit && open && verified && !limitReached;

  return (
    <div className="space-y-8">
      <PortalBreadcrumb items={[{ label: "Assigned requirements", href: "/recruiter/requirements" }, { label: assignment.title || "Requirement" }]} />
      <PageHeader
        eyebrow={assignment.requirement?.code ?? assignment.job?.code}
        title={assignment.title || "Requirement"}
        description={location || undefined}
        backLink={{ href: "/recruiter/requirements", label: "Back to requirements" }}
        status={
          <StatusBadge tone={status.tone} size="md">
            {status.label}
          </StatusBadge>
        }
        actions={mayAdd ? [{ label: "Submit a candidate", href: submitHref, icon: <UserPlus aria-hidden="true" /> }] : undefined}
      />

      {!open ? (
        <Callout tone="neutral" title="Not open for submissions">
          This assignment is {status.label.toLowerCase()}. You can still follow the candidates you submitted.
        </Callout>
      ) : limitReached ? (
        <Callout tone="warning" title="Submission limit reached">
          You have used all {assignment.submissionLimit} submissions for this requirement. Withdrawn submissions do not count towards the limit.
        </Callout>
      ) : !verified ? (
        <Callout tone="info" title="Verification needed" action={{ label: "Go to verification", href: "/recruiter/profile/verification" }}>
          Your agency must be verified before you can submit candidates.
        </Callout>
      ) : null}

      <FigureStrip
        label="This requirement at a glance"
        items={[
          { key: "positions", label: "Positions to fill", value: assignment.positionsTarget ?? assignment.requirement?.totalPositions ?? null },
          { key: "slots", label: "Your submissions", value: assignment.submissionsUsed, hint: slotsLeftText(assignment) },
          {
            key: "due",
            label: "Due date",
            value: assignment.dueDate ? <DateText value={assignment.dueDate} dateOnly /> : null,
            hint: open && days !== null ? (days < 0 ? "Past the due date" : days === 0 ? "Due today" : `${days} ${days === 1 ? "day" : "days"} left`) : undefined,
            attention: open && days !== null && days <= 7,
          },
          { key: "assigned", label: "Assigned", value: <DateText value={assignment.createdAt} timeZone={timeZone} /> },
        ]}
      />

      <div className="grid gap-8 lg:grid-cols-3">
        <div className="min-w-0 space-y-8 lg:col-span-2">
          <LookSection id="instructions" title="Instructions from Venkat Sai">
            {assignment.instructions ? <p className="text-sm leading-6 whitespace-pre-line text-foreground">{assignment.instructions}</p> : <p className="text-sm text-muted-foreground">No special instructions.</p>}
            {assignment.requirement && assignment.targetJobs.length ? (
              <p className="text-sm text-muted-foreground">
                <span className="font-medium text-foreground">Jobs you can submit to: </span>
                {assignment.targetJobs.map((j) => `${j.title} (${j.code})`).join(", ")}
              </p>
            ) : null}
          </LookSection>

          <LookSection id="roles" title="Roles">
            <RequirementRoles lines={assignment.requirementLines} />
          </LookSection>

          {submissions ? (
            <LookSection id="your-submissions" title="Your submissions for this requirement" description="Our review and where each candidate is now.">
              <SubmissionCards
                items={toSubmissionCards(submissions.items, stages)}
                timeZone={timeZone}
                label="Your submissions for this requirement"
                showJob={Boolean(assignment.requirement)}
                empty={
                  <EmptyState
                    size="sm"
                    variant="plain"
                    icon={<Inbox aria-hidden="true" />}
                    title="No submissions yet"
                    description="Candidates you submit for this requirement appear here."
                    primaryAction={mayAdd ? { label: "Submit a candidate", href: submitHref } : undefined}
                  />
                }
              />
            </LookSection>
          ) : null}
        </div>

        <aside className="min-w-0 space-y-6" aria-label="Commission terms">
          <SectionCard title="Your commission terms" description="Agreed for this assignment. Paid by Venkat Sai after the conditions are met; never charged to candidates.">
            {terms.model ? (
              <KeyValueList
                items={[
                  { label: "Model", value: COMMISSION_MODEL_LABELS[terms.model] ?? terms.model },
                  { label: "Amount", value: terms.amountMinor !== undefined && terms.currency ? <MoneyText amountMinor={terms.amountMinor} currency={terms.currency} /> : null },
                  { label: "Rate", value: terms.percentBasisPoints !== undefined ? `${terms.percentBasisPoints / 100}%` : null },
                  { label: "Payable", value: terms.payableAfterDays !== undefined ? `${terms.payableAfterDays} days after joining` : null },
                  { label: "Notes", value: terms.notes ?? null },
                ]}
                emptyText="Not specified"
              />
            ) : (
              <p className="text-sm text-muted-foreground">The terms of your partner agreement apply. See your agency profile.</p>
            )}
          </SectionCard>
          <Callout tone="neutral" title="Consent and fair recruitment">
            Submit only people who agreed to be put forward for this requirement. Candidates are never charged for being submitted, interviewed or placed.
          </Callout>
        </aside>
      </div>
    </div>
  );
}
