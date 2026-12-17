import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import { formatMinorPlain, minorUnitsFor } from "@/modules/commercial/money";
import { saveOfficeExpenseAction } from "@/modules/office-expenses/actions";
import type { OfficeExpenseItem } from "@/modules/office-expenses/types";

import { ReceiptField, type OfficeExpenseFormData } from "./expense-form";

/** Add or edit cash put into the petty cash box (raises its balance in that currency). */
export function PettyCashForm({ entry, data }: { entry?: OfficeExpenseItem; data: OfficeExpenseFormData }) {
  const fields: AdminFieldSpec[] = [
    { name: "spentOn", label: "Date put in", kind: "date", required: true, defaultValue: entry?.spentOn ?? data.today },
    { name: "amount", label: "Amount", kind: "number", required: true, min: 0, step: "any", defaultValue: entry ? formatMinorPlain(entry.amountMinor, minorUnitsFor(entry.currency)) : null },
    { name: "currency", label: "Currency", kind: "search-select", options: data.currencies, required: true, defaultValue: entry?.currency ?? data.defaultCurrency },
    { name: "note", label: "Note", kind: "textarea", optional: true, rows: 2, hint: "For example: withdrawn from the bank for the petty cash box.", defaultValue: entry?.note ?? null },
  ];
  return (
    <ActionForm
      action={saveOfficeExpenseAction}
      hidden={{ id: entry?.id, kind: "petty_cash_in" }}
      fields={fields}
      columns={2}
      submitLabel="Save"
      intro={<p className="text-sm text-muted-foreground">Cash put into the petty cash box. Expenses paid from petty cash are taken off its balance.</p>}
      testId={entry ? `petty-cash-form-${entry.id}` : "petty-cash-form"}
    >
      <ReceiptField entry={entry} receipts={data.receipts} />
    </ActionForm>
  );
}
