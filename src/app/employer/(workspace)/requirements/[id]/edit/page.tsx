import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { RequirementForm } from "@/components/employer/requirement-form";
import { RequirementWizard } from "@/components/employer/requirement-wizard/requirement-wizard";
import { PortalBreadcrumb } from "@/components/layout/portal-breadcrumb";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { sp as readParam, type SearchParams } from "@/lib/http";
import { requireOrgMember } from "@/modules/identity/authz";
import { getOrgRequirement } from "@/modules/operations/queries";
import { employerKindOf } from "@/modules/organizations/employer-kind";
import { featureOn } from "@/modules/settings/feature-gate";

import { loadRequirementAttachments, loadRequirementFormOptions, loadRequirementSubmitBlock, requirementFormDefaults } from "../../_lib/form-data";

export const metadata: Metadata = { title: "Edit requirement" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Edit a draft: the one-page form, or the guided steps with `?form=steps` while `employer.guided_requirement` is on. */
export default async function EditRequirementPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const ctx = await requireOrgMember("employer", "employer.requirements.manage");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!UUID.test(id)) notFound();
  const requirement = await getOrgRequirement(ctx, id);
  if (!requirement) notFound();
  // Only drafts are editable (submitted requirements are changed through Venkat Sai).
  if (requirement.status !== "draft") redirect(`/employer/requirements/${id}`);
  const [{ options, defaultCurrency }, submitBlockedReason, attachments, guidedOn] = await Promise.all([
    loadRequirementFormOptions(ctx),
    loadRequirementSubmitBlock(ctx),
    loadRequirementAttachments(ctx, requirement.attachmentFileIds),
    featureOn("employer.guided_requirement"),
  ]);
  const guided = guidedOn && readParam(sp, "form") === "steps";
  const agency = employerKindOf(ctx.organization) === "travel_agency";
  const formProps = {
    requirementId: id,
    organizationId: ctx.organization.id,
    defaults: requirementFormDefaults(requirement),
    attachments,
    options,
    defaultCurrency,
    submitBlockedReason,
  };
  return (
    <div className="space-y-8">
      <PortalBreadcrumb
        items={[{ label: agency ? "Manpower requirements" : "Workforce requirements", href: "/employer/requirements" }, { label: requirement.title, href: `/employer/requirements/${id}` }, { label: "Edit" }]}
      />
      <PageHeader title={`Edit ${requirement.title}`} eyebrow={requirement.code} backLink={{ href: `/employer/requirements/${id}`, label: "Back to requirement" }} />
      {requirement.statusReason ? (
        <Callout tone="warning" title="Venkat Sai asked for changes">
          {requirement.statusReason}
        </Callout>
      ) : null}
      {guided ? (
        <RequirementWizard {...formProps} agency={agency} />
      ) : (
        <>
          {guidedOn ? (
            <p className="text-sm text-muted-foreground">
              Prefer short steps?{" "}
              <Link href={`/employer/requirements/${id}/edit?form=steps`} className="font-medium text-teal-strong underline underline-offset-4">
                Continue in steps
              </Link>
            </p>
          ) : null}
          <RequirementForm {...formProps} />
        </>
      )}
    </div>
  );
}
