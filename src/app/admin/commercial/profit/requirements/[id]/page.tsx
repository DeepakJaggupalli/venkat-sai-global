import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { RequirementMoneyCards } from "@/components/admin/requirement-costs/requirement-money-cards";
import { MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { REQUIREMENT_STATUS_LABELS } from "@/modules/operations/constants";
import { getRequirementMoney } from "@/modules/requirement-costs/queries";
import { REQUIREMENT_COSTS_FEATURE, REQUIREMENT_COSTS_READ } from "@/modules/requirement-costs/rules";
import { requireFeature } from "@/modules/settings/feature-gate";

import { COMMERCIAL_CRUMB } from "../../../_lib/nav";
import { PROFIT_BASE } from "../../_components/profit-tables";

export const metadata: Metadata = { title: "Requirement costs and profit" };

/**
 * /admin/commercial/profit/requirements/[id] — costs and profit of one requirement for finance staff, who see revenue
 * reports but not the requirement page itself (the Finance role has no requirements.view).
 */
export default async function RequirementProfitPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff(REQUIREMENT_COSTS_READ);
  await requireFeature(REQUIREMENT_COSTS_FEATURE);
  const { id } = await params;
  const money = await getRequirementMoney(staff, id);
  if (!money) notFound();
  const r = money.requirement;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${r.code} · ${REQUIREMENT_STATUS_LABELS[r.status]}`}
        title={r.title}
        description={money.employerName ?? "No employer account"}
        meta={
          r.quotedFeeMinor != null && r.quotedFeeCurrency ? (
            <span className="text-sm text-muted-foreground">
              Quoted fee: <MoneyText amountMinor={r.quotedFeeMinor} currency={r.quotedFeeCurrency} /> (for comparison only; a quote is not counted until it is invoiced)
            </span>
          ) : undefined
        }
        breadcrumbs={[COMMERCIAL_CRUMB, { label: "Costs and profit", href: PROFIT_BASE }, { label: r.code }]}
        actions={staffCan(staff, "requirements.view") ? [{ label: "Open requirement", href: `/admin/requirements/${r.id}`, icon: <ExternalLink />, variant: "outline" }] : undefined}
      />
      <RequirementMoneyCards ctx={staff} money={money} />
    </div>
  );
}
