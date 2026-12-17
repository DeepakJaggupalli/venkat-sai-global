import type { Metadata } from "next";
import Link from "next/link";

import { RequirementForm } from "@/components/employer/requirement-form";
import { RequirementWizard } from "@/components/employer/requirement-wizard/requirement-wizard";
import { PortalBreadcrumb } from "@/components/layout/portal-breadcrumb";
import { PageHeader } from "@/components/shared/page-header";
import { sp as readParam, type SearchParams } from "@/lib/http";
import { requireOrgMember } from "@/modules/identity/authz";
import { employerKindOf } from "@/modules/organizations/employer-kind";
import { featureOn } from "@/modules/settings/feature-gate";

import { loadRequirementFormOptions, loadRequirementSubmitBlock } from "../_lib/form-data";

export const metadata: Metadata = { title: "New workforce requirement" };

/** New requirement: the guided form in steps while `employer.guided_requirement` is on (`?form=full` = one page). */
export default async function NewRequirementPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireOrgMember("employer", "employer.requirements.manage");
  const [sp, guidedOn, { options, defaultCurrency }, submitBlockedReason] = await Promise.all([
    searchParams,
    featureOn("employer.guided_requirement"),
    loadRequirementFormOptions(ctx),
    loadRequirementSubmitBlock(ctx),
  ]);
  const guided = guidedOn && readParam(sp, "form") !== "full";
  const agency = employerKindOf(ctx.organization) === "travel_agency";
  return (
    <div className="space-y-8">
      <PortalBreadcrumb items={[{ label: agency ? "Manpower requirements" : "Workforce requirements", href: "/employer/requirements" }, { label: "New requirement" }]} />
      <PageHeader
        title={agency ? "New manpower request" : "New workforce requirement"}
        description={
          guided
            ? `Answer a few short steps about the ${agency ? "workers your client needs" : "people you need"}, check the summary and submit. Save a draft at any step.`
            : agency
              ? "List every trade your client needs. Save a draft at any time; submit when it is ready and Venkat Sai will review it and get back to you."
              : "List every trade you need. Save a draft at any time; submit when it is ready and Venkat Sai will review it and get back to you."
        }
        backLink={{ href: "/employer/requirements", label: "Back to requirements" }}
      />
      {guided ? (
        <RequirementWizard organizationId={ctx.organization.id} defaults={{}} attachments={[]} options={options} defaultCurrency={defaultCurrency} submitBlockedReason={submitBlockedReason} agency={agency} />
      ) : (
        <>
          {guidedOn ? (
            <p className="text-sm text-muted-foreground">
              Prefer short steps?{" "}
              <Link href="/employer/requirements/new" className="font-medium text-teal-strong underline underline-offset-4">
                Use the guided form
              </Link>
            </p>
          ) : null}
          <RequirementForm organizationId={ctx.organization.id} defaults={{}} attachments={[]} options={options} defaultCurrency={defaultCurrency} submitBlockedReason={submitBlockedReason} />
        </>
      )}
    </div>
  );
}
