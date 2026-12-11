import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";

import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterPendingRegion, FilterScope, FilterSelect } from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { humanize } from "@/lib/format";
import { sp, type SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { PARTNER_CHECK_STATE_LABELS, PARTNER_CHECK_STATE_TONES } from "@/modules/partner-trust/labels";
import { partnerTrustHref } from "@/modules/partner-trust/links";
import { listPartnerTrustRows } from "@/modules/partner-trust/queries";
import { PARTNER_CHECK_STATES } from "@/modules/partner-trust/rules";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { VERIFY_STAFF_PATH } from "@/modules/staff-check/links";

import { PartnerTabs } from "../_components/partner-tabs";

export const metadata: Metadata = { title: "Trust · Partners" };

const STATE_FILTERS = [...PARTNER_CHECK_STATES, "none"] as const;

/**
 * Sourcing partner trust (partners.view): per partner, whether workers can check it on Verify our staff, who accepted
 * the code of conduct, candidates referred and departed, money demand reports and complaints. Facts from our own
 * records only: no score, nothing automatic.
 */
export default async function PartnerTrustPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff(["partners.view", "partners.manage"], "any");
  await requireFeature("ops.partner_trust");
  const params = await searchParams;
  const state = STATE_FILTERS.find((s) => s === sp(params, "check"));
  const openReports = sp(params, "reports") === "open";
  const [rows, publicCheckOn] = await Promise.all([listPartnerTrustRows(ctx, { state, openReports }), featureOn("site.staff_check")]);
  const filtered = Boolean(state || openReports);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Partner trust"
        description="For each sourcing partner: whether workers can check it on the public Verify our staff page, who accepted the code of conduct, the candidates it referred and how far they got, and the money demand reports and complaints linked to it. Live from our records."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Partners", href: "/admin/partners" }, { label: "Trust" }]}
        actions={publicCheckOn ? [{ label: "Open the public check", href: VERIFY_STAFF_PATH, variant: "outline", external: true }] : undefined}
      />
      <PartnerTabs />
      <FilterScope>
        <FilterBar paramKeys={["check", "reports"]}>
          <FilterSelect param="check" label="Public check" allLabel="Any public check state" options={STATE_FILTERS.map((s) => ({ value: s, label: PARTNER_CHECK_STATE_LABELS[s] }))} />
          <FilterSelect param="reports" label="Money reports" allLabel="All partners" options={[{ value: "open", label: "Has open money reports" }]} />
        </FilterBar>
        <FilterPendingRegion>
          <DataTable
            caption="Sourcing partners"
            rows={rows}
            getRowId={(r) => r.organizationId}
            rowHref={(r) => partnerTrustHref(r.organizationId)}
            rowLabel={(r) => `Open trust page of ${r.name}`}
            columns={[
              {
                id: "partner",
                header: "Partner",
                primary: true,
                cell: (r) => (
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{r.name}</p>
                    {r.orgStatus !== "verified" ? <p className="text-xs text-muted-foreground">Organisation: {humanize(r.orgStatus)}</p> : null}
                  </div>
                ),
              },
              {
                id: "check",
                header: "Public check",
                cell: (r) => (
                  <StatusBadge size="sm" tone={PARTNER_CHECK_STATE_TONES[r.checkState ?? "none"]}>
                    {PARTNER_CHECK_STATE_LABELS[r.checkState ?? "none"]}
                  </StatusBadge>
                ),
              },
              { id: "contacts", header: "Contacts", align: "right", hideOnMobile: true, cell: (r) => r.identifierCount },
              { id: "conduct", header: "Code of conduct", cell: (r) => `${r.conductAccepted} of ${r.submittingMembers} who submit` },
              { id: "referred", header: "Referred", align: "right", cell: (r) => r.referred },
              { id: "departed", header: "Departed", align: "right", cell: (r) => r.departed },
              {
                id: "reports",
                header: "Open money reports",
                align: "right",
                cell: (r) =>
                  r.openMoneyReports > 0 ? (
                    <StatusBadge size="sm" tone="danger">
                      {r.openMoneyReports}
                    </StatusBadge>
                  ) : (
                    0
                  ),
              },
              { id: "complaints", header: "Complaints", align: "right", cell: (r) => r.complaints },
            ]}
            empty={
              <EmptyState
                icon={<ShieldCheck />}
                title={filtered ? "No partners match these filters" : "No sourcing partners yet"}
                description={filtered ? "Try different filters." : "Recruitment partners appear here once their organisation is created."}
              />
            }
          />
        </FilterPendingRegion>
      </FilterScope>
    </div>
  );
}
