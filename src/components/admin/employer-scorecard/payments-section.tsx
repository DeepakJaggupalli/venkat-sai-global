import { Wallet } from "lucide-react";
import Link from "next/link";

import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { SectionCard } from "@/components/shared/section-card";
import type { EmployerScorecard } from "@/modules/employer-scorecard/types";

const days = (n: number | null) => (n === null ? "—" : `${n} ${n === 1 ? "day" : "days"}`);

/**
 * How the employer pays our invoices, one row per currency (never added or converted across currencies). Amounts need
 * commercial.view; without it a short note says so (the days still show in the signal reasons).
 */
export function PaymentsSection({ scorecard }: { scorecard: EmployerScorecard }) {
  const { payments, thresholds, organization } = scorecard;
  const months = thresholds.lookbackMonths;
  return (
    <SectionCard
      id="scorecard-payments"
      title="Payment behaviour"
      icon={<Wallet />}
      description="Issued invoices to this employer, including per-worker invoices; drafts, void invoices and credit notes are left out. Each currency is shown on its own. Issued and unpaid invoices count all time."
    >
      {payments === null ? (
        <p className="text-sm text-muted-foreground">Payment details need finance access. The days an invoice is past due still show in the signal reasons above.</p>
      ) : payments.length ? (
        <div className="space-y-4">
          <DataTable
            caption="Invoices to this employer, per currency"
            bordered={false}
            rows={payments}
            getRowId={(p) => p.currency}
            columns={[
              { id: "currency", header: "Currency", primary: true, cell: (p) => <span className="font-medium">{p.currency}</span> },
              { id: "issued", header: "Invoices issued", align: "right", cell: (p) => p.issued },
              {
                id: "unpaid",
                header: "Unpaid",
                align: "right",
                cell: (p) =>
                  p.open ? (
                    <span>
                      {p.open} · <MoneyText amountMinor={p.outstandingMinor} currency={p.currency} tabular />
                    </span>
                  ) : (
                    0
                  ),
              },
              { id: "overdue", header: "Oldest past due", align: "right", cell: (p) => days(p.oldestDaysPastDue) },
              { id: "paid", header: `Paid, last ${months} months`, align: "right", cell: (p) => p.paidInWindow },
              { id: "late", header: `Paid late, last ${months} months`, align: "right", cell: (p) => p.paidLate },
              { id: "avg", header: `Average days late, last ${months} months`, align: "right", cell: (p) => days(p.avgDaysLate) },
            ]}
          />
          <p className="text-sm">
            <Link href={`/admin/commercial/invoices?org=${organization.id}`} className="font-medium underline underline-offset-4">
              Open this employer’s invoices
            </Link>
          </p>
        </div>
      ) : (
        <EmptyState size="sm" variant="plain" title="No invoices issued" description="Invoices issued to this employer appear here, per currency." />
      )}
    </SectionCard>
  );
}
