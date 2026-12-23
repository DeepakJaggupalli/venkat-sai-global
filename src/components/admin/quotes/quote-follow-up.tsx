import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { MoneyText } from "@/components/shared/money-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { humanize } from "@/lib/format";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { activateServiceAgreementAction, makeAdvanceInvoiceAction, makeServiceAgreementAction } from "@/modules/quotes/actions";
import type { QuoteDetail } from "@/modules/quotes/queries";
import { percentText } from "@/modules/quotes/rules";

type Props = { ctx: StaffContext; detail: QuoteDetail; agreementsOn: boolean; invoicesOn: boolean };

const linkClass = "font-medium text-teal-strong underline underline-offset-4";

/**
 * After acceptance: make the service agreement (a draft employer contract, then Activate) and the advance invoice (a
 * draft in the invoice editor, issued there). Each is one staff click behind its own switch; nothing happens by itself.
 */
export function QuoteFollowUp({ ctx, detail, agreementsOn, invoicesOn }: Props) {
  const { row, contract, invoice } = detail;
  const canWrite = staffCan(ctx, "commercial.invoices");
  const canContracts = canWrite && staffCan(ctx, "orgs.manage");
  const noOrg = !row.organizationId;

  return (
    <div className="space-y-5" data-testid="quote-follow-up">
      {noOrg ? <p className="text-sm text-muted-foreground">The requirement has no organisation, so no agreement or invoice can be made from here. Link the requirement to the employer&apos;s organisation first.</p> : null}

      {agreementsOn && !noOrg ? (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">Service agreement</h3>
          {contract ? (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span>
                {contract.title}
                {contract.reference ? ` (${contract.reference})` : ""}
              </span>
              <StatusBadge size="sm" tone={contract.status === "active" ? "success" : "neutral"} srPrefix="Agreement:">
                {humanize(contract.status)}
              </StatusBadge>
              {contract.status === "draft" && canContracts ? (
                <ActionButton action={activateServiceAgreementAction.bind(null, { id: row.id })} confirm={{ title: "Activate the service agreement?", description: "It becomes the employer's active managed recruitment contract from the date the quote was accepted.", confirmLabel: "Activate" }}>
                  Activate agreement
                </ActionButton>
              ) : null}
              {staffCan(ctx, "orgs.view") ? (
                <Link href={`/admin/organizations/${row.organizationId}`} className={linkClass}>
                  Open the organisation
                </Link>
              ) : null}
            </div>
          ) : canContracts ? (
            <>
              <p className="text-sm text-muted-foreground">A managed recruitment contract with these fees, payment terms, replacement period and terms, signed by {row.acceptedName}. It starts as a draft.</p>
              <ActionButton action={makeServiceAgreementAction.bind(null, { id: row.id })} variant="default" testId="quote-make-agreement">
                Make service agreement
              </ActionButton>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Making the agreement needs permission to manage organisations as well as invoices.</p>
          )}
        </div>
      ) : null}

      {invoicesOn && !noOrg ? (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">{row.advanceBasisPoints ? `Advance invoice (${percentText(row.advanceBasisPoints)})` : "Invoice"}</h3>
          {invoice ? (
            <div className="space-y-1 text-sm">
              <p className="flex flex-wrap items-center gap-3">
                <Link href={`/admin/commercial/invoices/${invoice.id}`} className={linkClass}>
                  {invoice.code ?? "Draft invoice"}
                </Link>
                <MoneyText amountMinor={invoice.totalMinor} currency={invoice.currency} />
                <StatusBadge size="sm" status={invoice.status} domain="invoice" />
              </p>
              <p className="text-muted-foreground">
                {invoice.status === "draft" ? "Check it and issue it in the invoice editor. " : ""}After it is issued, link it to the requirement in its Costs and profit section so the revenue counts.
              </p>
            </div>
          ) : canWrite ? (
            <>
              <p className="text-sm text-muted-foreground">
                {row.advanceBasisPoints ? `A draft with ${percentText(row.advanceBasisPoints)} of each line` : "A draft with the quote's lines"}, in {row.currency}, to the organisation. Taxes are worked out by the invoice editor.
              </p>
              <ActionButton action={makeAdvanceInvoiceAction.bind(null, { id: row.id })} variant="default" testId="quote-make-invoice">
                {row.advanceBasisPoints ? "Make advance invoice" : "Make invoice"}
              </ActionButton>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
