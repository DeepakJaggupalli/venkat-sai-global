import { Plus, ReceiptText } from "lucide-react";

import { ActionButton } from "@/components/admin/action-button";
import { ActionDialog } from "@/components/admin/action-dialog";
import { FileLink } from "@/components/files";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { SectionCard } from "@/components/shared/section-card";
import type { SelectOption } from "@/components/shared/types";
import { Button } from "@/components/ui/button";
import { removeRequirementCostAction } from "@/modules/requirement-costs/actions";
import { COST_CATEGORY_LABELS } from "@/modules/requirement-costs/labels";
import type { RequirementCostItem, RequirementMoney } from "@/modules/requirement-costs/types";

import { CostForm } from "./cost-form";

/** What a writer (commercial.payments) needs for the cost forms; null for read-only viewers. */
export type CostWriteData = { currencies: SelectOption[]; defaultCurrency: string; today: string };

function CostRowActions({ cost, requirementId, write }: { cost: RequirementCostItem; requirementId: string; write: CostWriteData }) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <ActionDialog
        title="Edit cost"
        size="lg"
        trigger={
          <Button size="sm" variant="ghost">
            Edit<span className="sr-only"> cost paid to {cost.paidTo}</span>
          </Button>
        }
      >
        <CostForm target={{ requirementId }} cost={cost} currencies={write.currencies} defaultCurrency={write.defaultCurrency} today={write.today} />
      </ActionDialog>
      <ActionButton
        action={removeRequirementCostAction.bind(null, { id: cost.id, requirementId })}
        variant="ghost"
        confirm={{ title: "Remove this cost?", description: "It no longer counts in the profit figures. The change stays in the audit log.", confirmLabel: "Remove cost", destructive: true }}
      >
        Remove<span className="sr-only"> cost paid to {cost.paidTo}</span>
      </ActionButton>
    </div>
  );
}

/** Costs recorded against a requirement, with add, edit and remove for writers. */
export function CostsCard({ money, write }: { money: RequirementMoney; write: CostWriteData | null }) {
  const { requirement, costs, costTotals } = money;
  const columns: DataTableColumn<RequirementCostItem>[] = [
    { id: "spentOn", header: "Date paid", nowrap: true, cell: (c) => <DateText value={c.spentOn} dateOnly /> },
    { id: "category", header: "What for", cell: (c) => COST_CATEGORY_LABELS[c.category] },
    {
      id: "paidTo",
      header: "Paid to",
      primary: true,
      cell: (c) => (
        <div className="min-w-0">
          <p className="font-medium break-words text-foreground">{c.paidTo}</p>
          {c.note ? <p className="text-xs break-words whitespace-pre-line text-muted-foreground">{c.note}</p> : null}
          {c.createdByName ? <p className="text-xs text-muted-foreground">Added by {c.createdByName}</p> : null}
        </div>
      ),
    },
    { id: "amount", header: "Amount", align: "right", nowrap: true, cell: (c) => <MoneyText amountMinor={c.amountMinor} currency={c.currency} tabular /> },
    {
      id: "receipt",
      header: "Receipt",
      cell: (c) =>
        c.receipt ? (
          <FileLink file={c.receipt} showMeta={false}>
            Receipt<span className="sr-only"> for the cost paid to {c.paidTo}</span>
          </FileLink>
        ) : (
          <span className="text-muted-foreground">
            <span aria-hidden="true">—</span>
            <span className="sr-only">No receipt</span>
          </span>
        ),
    },
  ];
  if (write) {
    columns.push({ id: "actions", header: <span className="sr-only">Actions</span>, mobileLabel: "Actions", align: "right", cell: (c) => <CostRowActions cost={c} requirementId={requirement.id} write={write} /> });
  }

  return (
    <SectionCard
      title={`Costs (${costs.length})`}
      description="What the office paid for this requirement. Only staff who can see revenue reports see this."
      flush
      action={
        write ? (
          <ActionDialog
            title="Add a cost"
            size="lg"
            trigger={
              <Button size="sm" variant="outline">
                <Plus aria-hidden="true" />
                Add cost
              </Button>
            }
          >
            <CostForm target={{ requirementId: requirement.id }} currencies={write.currencies} defaultCurrency={write.defaultCurrency} today={write.today} />
          </ActionDialog>
        ) : undefined
      }
    >
      <DataTable
        caption="Costs"
        rows={costs}
        getRowId={(c) => c.id}
        bordered={false}
        columns={columns}
        empty={<EmptyState icon={<ReceiptText />} size="sm" variant="plain" title="No costs yet" description="Add advertising, trade test, travel and other costs as you pay them." />}
        footer={
          costTotals.length ? (
            <p className="text-sm">
              <span className="font-medium">Total costs: </span>
              {costTotals.map((t, i) => (
                <span key={t.currency}>
                  {i ? <span className="text-muted-foreground"> · </span> : null}
                  <MoneyText amountMinor={t.amountMinor} currency={t.currency} tabular />
                </span>
              ))}
            </p>
          ) : undefined
        }
      />
    </SectionCard>
  );
}
