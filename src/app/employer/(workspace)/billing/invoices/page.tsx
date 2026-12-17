import type { Metadata } from "next";

import { PortalBillingInvoices } from "@/components/billing/portal/portal-records";
import { FigureStrip } from "@/components/employer/look/figure-strip";
import { formatMoney } from "@/lib/format";
import { logger } from "@/lib/logger";
import { getOrgBillingOverview } from "@/modules/commercial/queries";
import type { MoneyByCurrency } from "@/modules/commercial/types";
import { requireOrgMember, type OrgContext } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";

import { WorkerInvoicesSection } from "../_components/worker-invoices-section";

export const metadata: Metadata = { title: "Invoices" };

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Amount due, one figure per currency (amounts in different currencies are never added together). */
async function AmountDueStrip({ ctx }: { ctx: OrgContext<"employer"> }) {
  let outstanding: MoneyByCurrency[];
  try {
    outstanding = (await getOrgBillingOverview(ctx)).outstanding.filter((o) => o.amountMinor > 0);
  } catch (error) {
    logger.warn("Employer invoices: amount due unavailable", { error });
    return null;
  }
  return (
    <FigureStrip
      label="Amount due"
      items={
        outstanding.length
          ? outstanding.map((o) => ({ key: o.currency, label: `Due in ${o.currency}`, value: formatMoney(o.amountMinor, o.currency), hint: "Unpaid issued invoices" }))
          : [{ key: "none", label: "Amount due", value: "Nothing due", hint: "No unpaid invoices" }]
      }
    />
  );
}

/** Company / Travel Agency portal invoices: amount due per currency, worker invoices (with PDF downloads), then every document. */
export default async function BillingInvoicesPage({ searchParams }: PageProps) {
  const ctx = await requireOrgMember("employer", "employer.billing.view");
  return (
    <PortalBillingInvoices
      portal="employer"
      ctx={ctx}
      searchParams={await searchParams}
      intro={
        <>
          {(await featureOn("employer.new_look")) ? <AmountDueStrip ctx={ctx} /> : null}
          <WorkerInvoicesSection ctx={ctx} />
        </>
      }
    />
  );
}
