import { Scale } from "lucide-react";
import Link from "next/link";

import { MarginText, ProfitAmount } from "@/components/admin/requirement-costs/profit-cells";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { withParams } from "@/lib/http";
import { REQUIREMENT_STATUS_LABELS } from "@/modules/operations/constants";
import { NO_EMPLOYER_LABEL, UNCOUNTED_INVOICES_LABEL } from "@/modules/requirement-costs/labels";
import type { ProfitRow } from "@/modules/requirement-costs/profit";
import type { EmployerProfitRow, ReportPeriod, RequirementProfitRow } from "@/modules/requirement-costs/types";

export const PROFIT_BASE = "/admin/commercial/profit";

/** Money columns shared by every profit table: one currency per row, never added across rows. */
function moneyColumns<T extends ProfitRow>(): DataTableColumn<T>[] {
  return [
    { id: "currency", header: "Currency", nowrap: true, cell: (r) => <span className="font-medium">{r.currency}</span> },
    { id: "revenue", header: "Invoiced (before tax)", align: "right", cell: (r) => <MoneyText amountMinor={r.revenueMinor} currency={r.currency} tabular /> },
    { id: "costs", header: "Costs", align: "right", cell: (r) => <MoneyText amountMinor={r.costsMinor} currency={r.currency} tabular /> },
    { id: "profit", header: "Profit", align: "right", cell: (r) => <ProfitAmount amountMinor={r.profitMinor} currency={r.currency} /> },
    { id: "margin", header: "Margin", align: "right", cell: (r) => <MarginText basisPoints={r.marginBasisPoints} /> },
    { id: "collected", header: "Collected (incl. tax)", align: "right", hideOnMobile: true, cell: (r) => <MoneyText amountMinor={r.collectedMinor} currency={r.currency} tabular /> },
    { id: "toCollect", header: "Still to collect (incl. tax)", align: "right", hideOnMobile: true, cell: (r) => <MoneyText amountMinor={r.toCollectMinor} currency={r.currency} tabular /> },
  ];
}

function NothingYet() {
  return <EmptyState icon={<Scale />} size="sm" variant="plain" title="Nothing for this period" description="Costs you add and invoices you issue to employers appear here." />;
}

/** Totals per currency for the whole period and employer filter (not limited by the row cap). */
export function TotalsTable({ rows }: { rows: ProfitRow[] }) {
  return <DataTable caption="Totals by currency" rows={rows} getRowId={(r) => r.currency} bordered={false} columns={moneyColumns<ProfitRow>()} empty={<NothingYet />} />;
}

/**
 * One row per requirement and currency; the rows for uncounted employer invoices come last. `canCount`: the viewer can
 * count invoices (commercial.payments), so the hint points at the report's "Count an invoice" action.
 */
export function RequirementProfitTable({ rows, canCount }: { rows: RequirementProfitRow[]; canCount: boolean }) {
  return (
    <DataTable
      caption="Profit by requirement"
      rows={rows}
      getRowId={(r) => `${r.requirementId ?? "uncounted"}-${r.currency}`}
      bordered={false}
      rowLink={(r) => (r.requirementId ? { href: `${PROFIT_BASE}/requirements/${r.requirementId}`, label: `Open costs and profit of ${r.code}` } : null)}
      columns={[
        {
          id: "requirement",
          header: "Requirement",
          primary: true,
          cell: (r) =>
            r.requirementId ? (
              <div className="min-w-0">
                <p className="font-medium text-foreground">
                  <span className="tabular-nums">{r.code}</span> · {r.title}
                </p>
                <p className="text-xs text-muted-foreground">{[r.employerName ?? NO_EMPLOYER_LABEL, r.status ? REQUIREMENT_STATUS_LABELS[r.status] : null].filter(Boolean).join(" · ")}</p>
              </div>
            ) : (
              <div className="min-w-0">
                <p className="font-medium text-foreground">{UNCOUNTED_INVOICES_LABEL}</p>
                <p className="text-xs text-muted-foreground">Employer invoices no requirement counts yet.{canCount ? " Count them with Count an invoice above." : null}</p>
              </div>
            ),
        },
        ...moneyColumns<RequirementProfitRow>(),
      ]}
      empty={<NothingYet />}
    />
  );
}

/** One row per employer and currency; costs of requirements without an employer account come last. */
export function EmployerProfitTable({ rows, period, canOpenOrganizations }: { rows: EmployerProfitRow[]; period: ReportPeriod; canOpenOrganizations: boolean }) {
  return (
    <DataTable
      caption="Profit by employer"
      rows={rows}
      getRowId={(r) => `${r.organizationId ?? "none"}-${r.currency}`}
      bordered={false}
      columns={[
        {
          id: "employer",
          header: "Employer",
          primary: true,
          cell: (r) =>
            r.organizationId ? (
              <div className="min-w-0 space-y-0.5">
                <p className="font-medium text-foreground">
                  {canOpenOrganizations ? (
                    <Link className="text-teal-strong underline underline-offset-4" href={`/admin/organizations/${r.organizationId}`}>
                      {r.employerName}
                    </Link>
                  ) : (
                    r.employerName
                  )}
                </p>
                <Link className="text-xs text-teal-strong underline underline-offset-4" href={withParams(PROFIT_BASE, undefined, { view: null, org: r.organizationId, from: period.from, to: period.to })}>
                  Requirements<span className="sr-only"> of {r.employerName}</span>
                </Link>
              </div>
            ) : (
              <div className="min-w-0">
                <p className="font-medium text-foreground">{NO_EMPLOYER_LABEL}</p>
                <p className="text-xs text-muted-foreground">Requests from the public form with no invoice counted yet.</p>
              </div>
            ),
        },
        ...moneyColumns<EmployerProfitRow>(),
        { id: "requirements", header: "Requirements with costs", align: "right", hideOnMobile: true, cell: (r) => <span className="tabular-nums">{r.requirementsWithCosts}</span> },
      ]}
      empty={<NothingYet />}
    />
  );
}
