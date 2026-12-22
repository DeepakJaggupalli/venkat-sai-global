import type { Metadata } from "next";

import { FigureStrip } from "@/components/employer/look/figure-strip";
import { PortalBreadcrumb } from "@/components/layout/portal-breadcrumb";
import { daysUntil } from "@/components/recruiter/labels";
import { ConductReminderCard } from "@/components/recruiter/new-look/conduct-reminder-card";
import { slotsLeftText } from "@/components/recruiter/new-look/requirement-cards";
import { SubmitCandidateForm } from "@/components/recruiter/submit-candidate-form";
import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { logger } from "@/lib/logger";
import { requireOrgMember } from "@/modules/identity/authz";
import { conductReminder } from "@/modules/partner-portal/conduct-reminder";
import { recruiterConductHref } from "@/modules/partner-trust/links";
import { getConductStatus } from "@/modules/partner-trust/queries";
import { PARTNER_CONSENT_ATTESTATION } from "@/modules/recruitment/partner-submissions";
import { getAssignmentForPartner } from "@/modules/recruitment/queries";
import { getSetting } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";

import { loadOr404, sp, viewerTimeZone } from "../../../_lib/page-utils";
import { listSubmittableCandidates } from "../../../_lib/queries";
import { ClassicSubmitPage } from "./_components/classic-submit";

export const metadata: Metadata = { title: "Submit a candidate" };

type Params = { assignmentId: string };

/**
 * Submit a candidate. partner.new_look on: the requirement's slots and due date beside the form; off: the previous
 * page. The code of conduct reminder (partner.conduct_reminders) shows in both; the conduct gate itself is unchanged
 * (this page and the service still require the current version before a submission).
 */
export default async function SubmitCandidatePage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireOrgMember("recruitment_partner", ["partner.requirements.view", "partner.candidates.submit"]);
  const { assignmentId } = await params;
  const timeZone = viewerTimeZone(ctx);
  const [newLook, reminder] = await Promise.all([
    featureOn("partner.new_look"),
    conductReminder(ctx).catch((error: unknown) => {
      logger.warn("Partner conduct reminder failed", { error });
      return null;
    }),
  ]);
  const backHref = `/recruiter/requirements/${assignmentId}`;
  const reminderCard = reminder ? <ConductReminderCard reminder={reminder} timeZone={timeZone} next={`${backHref}/submit`} /> : null;
  if (!newLook) return <ClassicSubmitPage params={params} searchParams={searchParams} reminder={reminderCard} />;

  const query = await searchParams;
  const assignment = await loadOr404(getAssignmentForPartner(ctx, assignmentId));
  const verified = ctx.organization.status === "verified";
  const limitReached = assignment.submissionLimit !== null && assignment.submissionsUsed >= assignment.submissionLimit;
  // Code of conduct (ops.partner_trust): each member accepts the current version before submitting (the service checks too).
  const conductMissing = (await featureOn("ops.partner_trust")) && !(await getConductStatus(ctx)).accepted;
  const otherBlock = assignment.status !== "active" ? "This requirement is not open for submissions." : limitReached ? "You have reached the submission limit for this requirement." : !verified ? "Your agency must be verified before you can submit candidates." : null;
  const blocked = otherBlock ?? (conductMissing ? "You must accept the code of conduct before you submit candidates. It takes a minute, and you come straight back here." : null);
  const blockedAction = !otherBlock && conductMissing ? { label: "Read and accept the code of conduct", href: recruiterConductHref(`${backHref}/submit`) } : { label: "Back to the requirement", href: backHref };

  const [candidates, countries, attributionDays] = blocked ? [[], [], 90] : await Promise.all([listSubmittableCandidates(ctx, assignment.id), countryOptions(), getSetting("recruitment.partner_attribution_days")]);
  const preselected = sp(query, "candidate");
  const days = daysUntil(assignment.dueDate);

  return (
    <div className="space-y-6">
      <PortalBreadcrumb items={[{ label: "Assigned requirements", href: "/recruiter/requirements" }, { label: assignment.title || "Requirement", href: backHref }, { label: "Submit a candidate" }]} />
      <PageHeader
        eyebrow={assignment.requirement?.code ?? assignment.job?.code}
        title="Submit a candidate"
        description={`For ${assignment.title || "this requirement"}. Venkat Sai reviews every submission before it reaches the employer.`}
        backLink={{ href: backHref, label: "Back to the requirement" }}
      />

      <FigureStrip
        label="This requirement"
        items={[
          { key: "slots", label: "Your submissions", value: assignment.submissionsUsed, hint: slotsLeftText(assignment) },
          {
            key: "due",
            label: "Due date",
            value: assignment.dueDate ? <DateText value={assignment.dueDate} dateOnly /> : null,
            hint: days !== null ? (days < 0 ? "Past the due date" : days === 0 ? "Due today" : `${days} ${days === 1 ? "day" : "days"} left`) : undefined,
          },
        ]}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          {blocked ? (
            <Callout tone="warning" title={otherBlock ? "You cannot submit to this requirement" : "Accept the code of conduct first"} action={blockedAction}>
              {blocked}
            </Callout>
          ) : (
            <SectionCard title="Candidate and consent" description="Fields marked with an asterisk are required.">
              <SubmitCandidateForm
                assignmentId={assignment.id}
                organizationId={ctx.organization.id}
                candidates={candidates.map((c) => ({ value: c.id, label: c.displayName, description: c.headline ?? undefined }))}
                targetJobs={assignment.targetJobs.map((j) => ({ value: j.id, label: `${j.title} (${j.code})` }))}
                countries={countries}
                attestation={PARTNER_CONSENT_ATTESTATION}
                attributionDays={Number(attributionDays) || 90}
                defaultMode={preselected && candidates.some((c) => c.id === preselected) ? "existing" : "new"}
                defaultCandidateId={preselected && candidates.some((c) => c.id === preselected) ? preselected : undefined}
              />
            </SectionCard>
          )}
        </div>
        <aside className="min-w-0 space-y-6" aria-label="Before you submit">
          {reminderCard}
          <Callout tone="neutral" title="Consent and fair recruitment">
            Submit only people who agreed to be put forward for this requirement. Candidates are never charged for being submitted, interviewed or placed.
          </Callout>
        </aside>
      </div>
    </div>
  );
}
