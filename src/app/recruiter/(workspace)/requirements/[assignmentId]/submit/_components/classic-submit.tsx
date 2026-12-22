import type { ReactNode } from "react";

import { PortalBreadcrumb } from "@/components/layout/portal-breadcrumb";
import { SubmitCandidateForm } from "@/components/recruiter/submit-candidate-form";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { requireOrgMember } from "@/modules/identity/authz";
import { recruiterConductHref } from "@/modules/partner-trust/links";
import { getConductStatus } from "@/modules/partner-trust/queries";
import { PARTNER_CONSENT_ATTESTATION } from "@/modules/recruitment/partner-submissions";
import { getAssignmentForPartner } from "@/modules/recruitment/queries";
import { getSetting } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";

import { loadOr404, sp } from "../../../../_lib/page-utils";
import { listSubmittableCandidates } from "../../../../_lib/queries";

/** The previous submit page, kept as it was for while partner.new_look is off, plus the conduct reminder slot (its own switch). */

type Params = { assignmentId: string };

export async function ClassicSubmitPage({ params, searchParams, reminder = null }: { params: Promise<Params>; searchParams: Promise<Record<string, string | string[] | undefined>>; reminder?: ReactNode }) {
  const ctx = await requireOrgMember("recruitment_partner", ["partner.requirements.view", "partner.candidates.submit"]);
  const { assignmentId } = await params;
  const query = await searchParams;
  const assignment = await loadOr404(getAssignmentForPartner(ctx, assignmentId));
  const verified = ctx.organization.status === "verified";
  const limitReached = assignment.submissionLimit !== null && assignment.submissionsUsed >= assignment.submissionLimit;
  // Code of conduct (ops.partner_trust): each member accepts the current version before submitting (the service checks too).
  const conductMissing = (await featureOn("ops.partner_trust")) && !(await getConductStatus(ctx)).accepted;
  const otherBlock = assignment.status !== "active" ? "This requirement is not open for submissions." : limitReached ? "You have reached the submission limit for this requirement." : !verified ? "Your agency must be verified before you can submit candidates." : null;
  const blocked = otherBlock ?? (conductMissing ? "You must accept the code of conduct before you submit candidates. It takes a minute, and you come straight back here." : null);
  const backHref = `/recruiter/requirements/${assignment.id}`;
  const blockedAction = !otherBlock && conductMissing ? { label: "Read and accept the code of conduct", href: recruiterConductHref(`${backHref}/submit`) } : { label: "Back to the requirement", href: backHref };

  const [candidates, countries, attributionDays] = blocked ? [[], [], 90] : await Promise.all([listSubmittableCandidates(ctx, assignment.id), countryOptions(), getSetting("recruitment.partner_attribution_days")]);
  const preselected = sp(query, "candidate");

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PortalBreadcrumb items={[{ label: "Assigned requirements", href: "/recruiter/requirements" }, { label: assignment.title || "Requirement", href: backHref }, { label: "Submit a candidate" }]} />
      <PageHeader
        eyebrow={assignment.requirement?.code ?? assignment.job?.code}
        title="Submit a candidate"
        description={`For ${assignment.title || "this requirement"}. Venkat Sai reviews every submission before it reaches the employer.`}
        backLink={{ href: backHref, label: "Back to the requirement" }}
      />
      {reminder}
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
  );
}
