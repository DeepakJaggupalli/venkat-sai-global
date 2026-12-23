import type { Metadata } from "next";
import { ClipboardList } from "lucide-react";

import { ASSIGNMENT_STATUS } from "@/components/recruiter/labels";
import { RequirementCards } from "@/components/recruiter/new-look/requirement-cards";
import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterSelect } from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { parsePage } from "@/lib/http";
import { requireOrgMember } from "@/modules/identity/authz";
import { listAssignmentsForPartner } from "@/modules/recruitment/queries";
import { featureOn } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";

import { canTakeSubmissions } from "../../_lib/dashboard-model";
import { sp } from "../../_lib/page-utils";
import { ClassicRequirementsPage, STATUS_VALUES } from "./_components/classic-requirements";

export const metadata: Metadata = { title: "Assigned requirements" };

type AssignmentStatus = (typeof STATUS_VALUES)[number];

/** Assigned requirements. partner.new_look on: cards with due date and slots left; off: the previous table, unchanged. */
export default async function RecruiterRequirementsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireOrgMember("recruitment_partner", "partner.requirements.view");
  if (!(await featureOn("partner.new_look"))) return <ClassicRequirementsPage searchParams={searchParams} />;

  const params = await searchParams;
  const rawStatus = sp(params, "status");
  const status = STATUS_VALUES.includes(rawStatus as AssignmentStatus) ? (rawStatus as AssignmentStatus) : undefined;
  const page = parsePage(params, { defaultSize: 21 });
  const [result, countries, tradeIcons] = await Promise.all([listAssignmentsForPartner(ctx, { status }, page), countryOptions(), featureOn("partner.trade_icons")]);
  const countryName = new Map(countries.map((c) => [c.value, c.label]));
  const verified = ctx.organization.status === "verified";
  const canSubmit = verified && ctx.permissions.has("partner.candidates.submit");

  return (
    <div className="space-y-6">
      <PageHeader title="Assigned requirements" description="Requirements Venkat Sai assigned to your agency: the place, the due date and how many submissions you have left. You only see what is assigned to you." />
      {!verified ? (
        <Callout tone="info" title="Verification needed to submit candidates" action={{ label: "Go to verification", href: "/recruiter/profile/verification" }}>
          Venkat Sai assigns requirements to verified agencies only.
        </Callout>
      ) : null}

      <FilterBar paramKeys={["status"]} label="Filter requirements">
        <FilterSelect param="status" label="Status" allLabel="All statuses" options={STATUS_VALUES.map((v) => ({ value: v, label: ASSIGNMENT_STATUS[v]!.label }))} />
      </FilterBar>

      <RequirementCards
        items={result.items}
        label="Requirements assigned to your agency"
        tradeIcons={tradeIcons}
        place={(a) => {
          const cc = a.job?.countryCode ?? a.requirement?.countryCode;
          return [a.job?.city ?? a.requirement?.locations, cc ? (countryName.get(cc) ?? cc) : null].filter(Boolean).join(", ") || null;
        }}
        canSubmit={(a) => canSubmit && canTakeSubmissions(a)}
        empty={
          <EmptyState
            icon={<ClipboardList aria-hidden="true" />}
            title={status ? "No requirements with this status" : "No requirements assigned yet"}
            description={
              verified
                ? "When Venkat Sai assigns a requirement to your agency you will be notified and it will appear here."
                : "Complete your agency verification so Venkat Sai can start assigning requirements to you."
            }
            primaryAction={verified ? { label: "Review your territories", href: "/recruiter/profile#territories" } : { label: "Complete verification", href: "/recruiter/profile/verification" }}
          />
        }
      />

      {result.pageCount > 1 ? (
        <Pagination pathname="/recruiter/requirements" searchParams={params} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="requirements" />
      ) : null}
    </div>
  );
}
