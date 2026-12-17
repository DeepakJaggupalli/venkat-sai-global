import Link from "next/link";

import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import { FileLink, FileUpload } from "@/components/files";
import type { SelectOption } from "@/components/shared/types";
import { formatMinorPlain, minorUnitsFor } from "@/modules/commercial/money";
import { saveOfficeExpenseAction } from "@/modules/office-expenses/actions";
import { OFFICE_EXPENSE_CATEGORY_OPTIONS, OFFICE_EXPENSE_METHOD_OPTIONS, REQUIREMENT_COST_RULE } from "@/modules/office-expenses/labels";
import type { OfficeExpenseItem } from "@/modules/office-expenses/types";

/** What both entry forms need from the page. */
export type OfficeExpenseFormData = {
  currencies: SelectOption[];
  defaultCurrency: string | null;
  /** Calendar day in the platform time zone ('YYYY-MM-DD'). */
  today: string;
  /** commercial.office_expenses_receipts: off = no upload field, a receipt already on the entry is kept. */
  receipts: boolean;
  /** Costs and profit page while that feature is on and the viewer may open it; null hides the link. */
  profitHref: string | null;
};

/** Receipt upload while receipts are on; otherwise the receipt already on the entry, kept as it is. */
export function ReceiptField({ entry, receipts }: { entry?: OfficeExpenseItem; receipts: boolean }) {
  if (receipts) {
    return <FileUpload purpose="office_expense_receipt" name="receiptFileId" label="Receipt" description="Photo or PDF of the bill, up to 10 MB. Only you can open it." defaultFiles={entry?.receipt ? [entry.receipt] : undefined} />;
  }
  if (!entry?.receipt) return null;
  return (
    <p className="text-sm text-muted-foreground">
      The receipt on this entry is kept:{" "}
      <FileLink file={entry.receipt} showMeta={false}>
        open receipt
      </FileLink>
    </p>
  );
}

/** Add or edit an office expense (running costs, paid from petty cash or otherwise). */
export function ExpenseForm({ entry, data }: { entry?: OfficeExpenseItem; data: OfficeExpenseFormData }) {
  const fields: AdminFieldSpec[] = [
    { name: "spentOn", label: "Date paid", kind: "date", required: true, defaultValue: entry?.spentOn ?? data.today },
    { name: "category", label: "What for", kind: "select", options: OFFICE_EXPENSE_CATEGORY_OPTIONS, required: true, placeholder: "Choose", defaultValue: entry?.category ?? null },
    { name: "amount", label: "Amount", kind: "number", required: true, min: 0, step: "any", defaultValue: entry ? formatMinorPlain(entry.amountMinor, minorUnitsFor(entry.currency)) : null },
    { name: "currency", label: "Currency", kind: "search-select", options: data.currencies, required: true, defaultValue: entry?.currency ?? data.defaultCurrency },
    { name: "method", label: "How paid", kind: "select", options: OFFICE_EXPENSE_METHOD_OPTIONS, required: true, placeholder: "Choose", defaultValue: entry?.method ?? null, hint: "From petty cash lowers the petty cash balance." },
    { name: "paidTo", label: "Paid to", required: true, placeholder: "Building owner, electricity board, internet provider", defaultValue: entry?.paidTo ?? null },
    { name: "note", label: "Note", kind: "textarea", optional: true, rows: 2, hint: "Only people with access to the expense book see it. No worker details here.", defaultValue: entry?.note ?? null },
  ];
  return (
    <ActionForm
      action={saveOfficeExpenseAction}
      hidden={{ id: entry?.id, kind: "expense" }}
      fields={fields}
      columns={2}
      submitLabel="Save expense"
      intro={
        <p className="text-sm text-muted-foreground">
          {REQUIREMENT_COST_RULE}
          {data.profitHref ? (
            <>
              {" "}
              <Link href={data.profitHref} className="font-medium text-foreground underline underline-offset-4">
                Open Costs and profit
              </Link>
            </>
          ) : null}
        </p>
      }
      testId={entry ? `office-expense-form-${entry.id}` : "office-expense-form"}
    >
      <ReceiptField entry={entry} receipts={data.receipts} />
    </ActionForm>
  );
}
