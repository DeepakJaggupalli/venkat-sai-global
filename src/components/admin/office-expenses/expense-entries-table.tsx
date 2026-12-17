import { NotebookPen } from "lucide-react";

import { ActionButton } from "@/components/admin/action-button";
import { ActionDialog } from "@/components/admin/action-dialog";
import { FileLink } from "@/components/files";
import { DataTable, type DataTableColumn } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { Button } from "@/components/ui/button";
import { removeOfficeExpenseAction } from "@/modules/office-expenses/actions";
import { OFFICE_EXPENSE_CATEGORY_LABELS, OFFICE_EXPENSE_KIND_LABELS, OFFICE_EXPENSE_METHOD_LABELS } from "@/modules/office-expenses/labels";
import type { OfficeExpenseItem } from "@/modules/office-expenses/types";

import { ExpenseForm, type OfficeExpenseFormData } from "./expense-form";
import { PettyCashForm } from "./petty-cash-form";

const NONE = (
  <span className="text-muted-foreground">
    <span aria-hidden="true">—</span>
    <span className="sr-only">None</span>
  </span>
);

const describe = (e: OfficeExpenseItem) => (e.kind === "petty_cash_in" ? "cash put into petty cash" : `expense paid to ${e.paidTo ?? ""}`);

function EntryActions({ entry, data }: { entry: OfficeExpenseItem; data: OfficeExpenseFormData }) {
  const pettyCash = entry.kind === "petty_cash_in";
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <ActionDialog
        title={pettyCash ? "Edit cash into petty cash" : "Edit expense"}
        size="lg"
        trigger={
          <Button size="sm" variant="ghost">
            Edit<span className="sr-only"> {describe(entry)}</span>
          </Button>
        }
      >
        {pettyCash ? <PettyCashForm entry={entry} data={data} /> : <ExpenseForm entry={entry} data={data} />}
      </ActionDialog>
      <ActionButton
        action={removeOfficeExpenseAction.bind(null, { id: entry.id })}
        variant="ghost"
        confirm={{ title: "Remove this entry?", description: "It no longer counts in the totals or the petty cash balance. The change stays in the audit log.", confirmLabel: "Remove entry", destructive: true }}
      >
        Remove<span className="sr-only"> {describe(entry)}</span>
      </ActionButton>
    </div>
  );
}

/** One month's entries, newest date first; collapses to cards on small screens. */
export function ExpenseEntriesTable({ entries, data, monthName }: { entries: OfficeExpenseItem[]; data: OfficeExpenseFormData; monthName: string }) {
  const columns: DataTableColumn<OfficeExpenseItem>[] = [
    { id: "spentOn", header: "Date", nowrap: true, cell: (e) => <DateText value={e.spentOn} dateOnly /> },
    {
      id: "what",
      header: "What for",
      primary: true,
      cell: (e) => (
        <div className="min-w-0">
          <p className="font-medium break-words text-foreground">{e.category ? OFFICE_EXPENSE_CATEGORY_LABELS[e.category] : OFFICE_EXPENSE_KIND_LABELS[e.kind]}</p>
          {e.paidTo ? <p className="text-sm break-words">Paid to {e.paidTo}</p> : null}
          {e.note ? <p className="text-xs break-words whitespace-pre-line text-muted-foreground">{e.note}</p> : null}
          {e.createdByName ? <p className="text-xs text-muted-foreground">Added by {e.createdByName}</p> : null}
        </div>
      ),
    },
    { id: "method", header: "How paid", cell: (e) => (e.method ? OFFICE_EXPENSE_METHOD_LABELS[e.method] : e.kind === "petty_cash_in" ? "Into petty cash" : NONE) },
    { id: "amount", header: "Amount", align: "right", nowrap: true, cell: (e) => <MoneyText amountMinor={e.amountMinor} currency={e.currency} tabular /> },
    {
      id: "receipt",
      header: "Receipt",
      cell: (e) =>
        e.receipt ? (
          <FileLink file={e.receipt} showMeta={false}>
            Receipt<span className="sr-only"> for the {describe(e)}</span>
          </FileLink>
        ) : (
          NONE
        ),
    },
    { id: "actions", header: <span className="sr-only">Actions</span>, mobileLabel: "Actions", align: "right", cell: (e) => <EntryActions entry={e} data={data} /> },
  ];
  return (
    <DataTable
      caption={`Office expenses and petty cash, ${monthName}`}
      rows={entries}
      getRowId={(e) => e.id}
      bordered={false}
      columns={columns}
      empty={<EmptyState icon={<NotebookPen />} size="sm" variant="plain" title={`Nothing recorded for ${monthName}`} description="Add rent, electricity, internet, travel and other office costs as you pay them, and cash you put into petty cash." />}
    />
  );
}
