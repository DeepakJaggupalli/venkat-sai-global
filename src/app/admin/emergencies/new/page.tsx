import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { EMERGENCY_CASE_KINDS } from "@/db/schema/worker-welfare";
import { sp, type SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";
import { openEmergencyCaseAction } from "@/modules/worker-welfare/actions";
import { EMERGENCY_KIND_LABELS } from "@/modules/worker-welfare/labels";
import { getHelpRequestCasePrefill, type HelpRequestCasePrefill } from "@/modules/worker-welfare/queries";
import { EMERGENCIES_FEATURE, EMERGENCIES_PATH, EMERGENCY_FROM_HELP_FEATURE, EMERGENCY_PERMISSION } from "@/modules/worker-welfare/rules";

export const metadata: Metadata = { title: "Open an emergency case" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Open an emergency case: blank, or from a help request (?helpRequest=<id>) with the worker and country filled in. */
export default async function NewEmergencyCasePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff(EMERGENCY_PERMISSION);
  await requireFeature(EMERGENCIES_FEATURE);
  const helpRequestId = sp(await searchParams, "helpRequest");
  let prefill: HelpRequestCasePrefill | null = null;
  if (helpRequestId) {
    if (!UUID.test(helpRequestId) || !(await featureOn(EMERGENCY_FROM_HELP_FEATURE))) notFound();
    prefill = await getHelpRequestCasePrefill(ctx, helpRequestId);
    if (!prefill) notFound();
  }
  const countries = await countryOptions();

  const fields: AdminFieldSpec[] = [
    { name: "kind", label: "What happened", kind: "select", required: true, options: EMERGENCY_CASE_KINDS.map((value) => ({ value, label: EMERGENCY_KIND_LABELS[value] })), defaultValue: "hospital" },
    { name: "personName", label: "Worker's name", required: !prefill?.personName, optional: Boolean(prefill?.personName), defaultValue: prefill?.personName ?? "", hint: prefill ? "Taken from the help request. Leave as it is unless it is wrong." : undefined },
    ...(prefill
      ? []
      : [{ name: "cvCode", label: "CV code (if the worker sent a CV)", optional: true, placeholder: "VSG-CV-000123", hint: "Links the CV, its insurance and its country to the case." } satisfies AdminFieldSpec]),
    { name: "countryCode", label: "Country", kind: "search-select", optional: true, allowClear: true, options: countries, defaultValue: prefill?.countryCode ?? null },
    { name: "place", label: "City, hospital, police station or court", optional: true },
    { name: "employerName", label: "Employer abroad", optional: true, defaultValue: prefill?.employerName ?? "" },
    { name: "reportedBy", label: "Who told us", optional: true, placeholder: "Family, employer, the worker, the embassy…" },
    { name: "note", label: "What we know so far", kind: "textarea", optional: true, rows: 4, wide: true, hint: "Staff only. Facts as reported; never shown to employers, partners or the worker." },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Open an emergency case"
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Emergency cases", href: EMERGENCIES_PATH }, { label: "Open a case" }]}
        description="The case gets a checklist for its kind and the official contacts for the country. You become its owner; staff with candidates access are told it was opened (code and kind only)."
      />
      {prefill ? <Callout tone="info" title={`From help request ${prefill.helpRequest.code}`}>The case is linked to the help request{prefill.cvCode ? ` and to CV ${prefill.cvCode}` : ""}. The help request itself stays as it is.</Callout> : null}
      <SectionCard title="Case details">
        <ActionForm action={openEmergencyCaseAction} hidden={{ helpRequestId: prefill?.helpRequest.id }} submitLabel="Open the case" columns={2} fields={fields} successHref={`${EMERGENCIES_PATH}/{id}`} testId="emergency-case-new-form" />
      </SectionCard>
    </div>
  );
}
