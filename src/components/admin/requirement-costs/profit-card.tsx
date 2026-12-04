import { Scale } from "lucide-react";
import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import type { SelectOption } from "@/components/shared/types";
import { unlinkRequirementInvoiceAction } from "@/modules/requirement-costs/actions";
import type { CountedInvoice, RequirementMoney } from "@/modules/requirement-costs/types";

import { CountInvoiceForm } from "./count-invoice-form";
import { MarginText, ProfitAmount } from "./profit-cells";

type ProfitCardProps = {
  money: RequirementMoney;
  /** Invoices that may be counted here; null for viewers who cannot write (commercial.payments). */
  invoiceOptions: SelectOption[] | null;
  /** Link invoice numbers to the invoice page (commercial.view). */
  canOpenInvoices: boolean;
  timeZone: string;
};

function CountedInvoiceItem({ invoice, requirementId, canWrite, canOpen, timeZone }: { invoice: CountedInvoice; requirementId: string; canWrite: boolean; canOpen: boolean; timeZone: string }) {
  const code = invoice.code ?? "Invoice";
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
      <div className="min-w-0 space-y-0.5">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {canOpen ? (
            <Link className="text-teal-strong tabular-nums underline underline-offset-4" href={`/admin/commercial/invoices/${invoice.id}`}>
              {code}
            </Link>
          ) : (
            <span className="tabular-nums">{code}</span>
          )}
          <StatusBadge status={invoice.status} domain="invoice" size="sm" />
        </p>
        <p className="text-xs text-muted-foreground">
          {invoice.issuedAt ? (
            <>
              Issued <DateText value={invoice.issuedAt} timeZone={timeZone} />
              {" · "}
            </>
          ) : null}
          <MoneyText amountMinor={invoice.netMinor} currency={invoice.currency} tabular /> before tax
          {invoice.creditedMinor ? (
            <>
              {" · "}
              <MoneyText amountMinor={invoice.creditedMinor} currency={invoice.currency} tabular /> credited
            </>
          ) : null}
        </p>
      </div>
      {canWrite ? (
        <ActionButton
          action={unlinkRequirementInvoiceAction.bind(null, { requirementId, invoiceId: invoice.id })}
          variant="ghost"
          confirm={{ title: `Stop counting ${code} here?`, description: "The invoice itself does not change. It no longer counts in this requirement's profit.", confirmLabel: "Remove invoice", destructive: true }}
        >
          Remove<span className="sr-only"> {code} from this requirement</span>
        </ActionButton>
      ) : null}
    </li>
  );
}

/** Profit per currency of one requirement, the invoices counted for it, and (writers) a form to count another. */
export function ProfitCard({ money, invoiceOptions, canOpenInvoices, timeZone }: ProfitCardProps) {
  const { requirement, profit, invoices, employerName, invoiceOrganizationId } = money;
  const canWrite = invoiceOptions !== null;
  const hint = invoiceOrganizationId
    ? `Issued invoices to ${employerName ?? "this employer"} that no other requirement counts.`
    : "This request came from the public form, so an invoice to any employer can be counted. The first one sets the employer: later invoices must be to the same employer.";

  return (
    <SectionCard title="Profit" description="Invoiced before tax minus costs, for each currency. Different currencies are never added together." flush>
      {profit.length ? (
        <DataTable
          caption="Profit by currency"
          rows={profit}
          getRowId={(p) => p.currency}
          bordered={false}
          columns={[
            { id: "currency", header: "Currency", primary: true, cell: (p) => <span className="font-medium">{p.currency}</span> },
            { id: "revenue", header: "Invoiced (before tax)", align: "right", cell: (p) => <MoneyText amountMinor={p.revenueMinor} currency={p.currency} tabular /> },
            { id: "costs", header: "Costs", align: "right", cell: (p) => <MoneyText amountMinor={p.costsMinor} currency={p.currency} tabular /> },
            { id: "profit", header: "Profit", align: "right", cell: (p) => <ProfitAmount amountMinor={p.profitMinor} currency={p.currency} /> },
            { id: "margin", header: "Margin", align: "right", cell: (p) => <MarginText basisPoints={p.marginBasisPoints} /> },
          ]}
        />
      ) : (
        <div className="px-4 pb-4 sm:px-5">
          <EmptyState icon={<Scale />} size="sm" title="No costs or invoices counted yet." description="Profit appears once you add a cost or count an invoice for this requirement." />
        </div>
      )}
      <div className="space-y-3 border-t border-border px-4 py-4 sm:px-5">
        <h3 className="text-sm font-semibold text-foreground">Invoices counted here</h3>
        {invoices.length ? (
          <ul className="divide-y divide-border">
            {invoices.map((invoice) => (
              <CountedInvoiceItem key={invoice.id} invoice={invoice} requirementId={requirement.id} canWrite={canWrite} canOpen={canOpenInvoices} timeZone={timeZone} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No invoices counted yet. Credit notes against a counted invoice count with it.</p>
        )}
        {invoiceOptions ? (
          <details className="rounded-lg border border-border p-3">
            <summary className="cursor-pointer text-sm font-medium">Count an invoice for this requirement</summary>
            <div className="mt-3">
              {invoiceOptions.length ? (
                <CountInvoiceForm target={{ requirementId: requirement.id }} invoiceOptions={invoiceOptions} hint={hint} />
              ) : (
                <p className="text-sm text-muted-foreground">
                  No invoices to count. {invoiceOrganizationId ? `Issue an invoice to ${employerName ?? "this employer"} first` : "Issue an invoice to the employer first"}; it then appears here.
                </p>
              )}
            </div>
          </details>
        ) : null}
      </div>
    </SectionCard>
  );
}
